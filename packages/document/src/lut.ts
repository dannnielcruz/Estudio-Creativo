/** LUT 3D de color (.cube) guardada en el proyecto: cuadrícula `size`³ de RGB a 8 bits, en base64. */
export interface LutItem { name: string; size: number; data: string }
/** Referencia de un clip a una LUT del proyecto; `amount` 0..1 mezcla con el original. */
export interface ClipLut { id: string; amount: number }

export const MAX_LUT_SIZE = 33;
export const MIN_LUT_SIZE = 2;
export const MAX_LUTS = 64;

const b64 = (u: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/**
 * Lee un archivo `.cube` 3D. Acepta `DOMAIN_MIN/MAX`; una LUT mayor de 33 se remuestrea a 33 (basta para color y pesa ~105 KB).
 * Lanza `Error` con un mensaje en español si el archivo no es una LUT 3D válida.
 */
export function parseCube(text: string, fallbackName = "LUT"): LutItem {
  let size = 0, title = "", dmin = [0, 0, 0], dmax = [1, 1, 1];
  const vals: number[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [key, ...rest] = line.split(/\s+/);
    if (key === "TITLE") { title = line.replace(/^TITLE\s+/, "").replace(/^"|"$/g, ""); continue; }
    if (key === "LUT_1D_SIZE") throw new Error("Esta LUT es 1D: solo se admiten LUT 3D (.cube con LUT_3D_SIZE).");
    if (key === "LUT_3D_SIZE") { size = parseInt(rest[0], 10); continue; }
    if (key === "DOMAIN_MIN") { dmin = rest.slice(0, 3).map(Number); continue; }
    if (key === "DOMAIN_MAX") { dmax = rest.slice(0, 3).map(Number); continue; }
    if (/^[A-Z_]+$/.test(key)) continue; // otras palabras clave
    const n = line.split(/\s+/).map(Number);
    if (n.length >= 3 && n.every((x) => Number.isFinite(x))) vals.push(n[0], n[1], n[2]);
  }
  if (!Number.isInteger(size) || size < MIN_LUT_SIZE || size > 256) throw new Error("No encuentro LUT_3D_SIZE: no parece una LUT .cube.");
  if (vals.length !== size ** 3 * 3) throw new Error(`La LUT está incompleta: esperaba ${size ** 3} filas y trae ${Math.floor(vals.length / 3)}.`);
  const norm = (v: number, c: number) => Math.min(1, Math.max(0, (v - dmin[c]) / ((dmax[c] - dmin[c]) || 1)));
  const out = Math.min(size, MAX_LUT_SIZE);
  const bytes = new Uint8Array(out ** 3 * 3);
  const at = (r: number, g: number, b: number, c: number) => norm(vals[((b * size + g) * size + r) * 3 + c], c);
  for (let b = 0; b < out; b++) for (let g = 0; g < out; g++) for (let r = 0; r < out; r++) {
    const o = ((b * out + g) * out + r) * 3;
    if (out === size) { for (let c = 0; c < 3; c++) bytes[o + c] = Math.round(at(r, g, b, c) * 255); continue; }
    // remuestreo trilineal a la cuadrícula más pequeña
    const fr = (r / (out - 1)) * (size - 1), fg = (g / (out - 1)) * (size - 1), fb = (b / (out - 1)) * (size - 1);
    const r0 = Math.floor(fr), g0 = Math.floor(fg), b0 = Math.floor(fb), r1 = Math.min(size - 1, r0 + 1), g1 = Math.min(size - 1, g0 + 1), b1 = Math.min(size - 1, b0 + 1);
    const tr = fr - r0, tg = fg - g0, tb = fb - b0;
    for (let c = 0; c < 3; c++) {
      const l = (x: number, y: number, z: number) => at(x, y, z, c);
      const c00 = l(r0, g0, b0) * (1 - tr) + l(r1, g0, b0) * tr, c10 = l(r0, g1, b0) * (1 - tr) + l(r1, g1, b0) * tr;
      const c01 = l(r0, g0, b1) * (1 - tr) + l(r1, g0, b1) * tr, c11 = l(r0, g1, b1) * (1 - tr) + l(r1, g1, b1) * tr;
      bytes[o + c] = Math.round(((c00 * (1 - tg) + c10 * tg) * (1 - tb) + (c01 * (1 - tg) + c11 * tg) * tb) * 255);
    }
  }
  return { name: title.slice(0, 60) || fallbackName.slice(0, 60), size: out, data: b64(bytes) };
}

const decoded = new WeakMap<LutItem, Uint8Array>();
export function lutBytes(l: LutItem): Uint8Array {
  let u = decoded.get(l);
  if (!u) { u = unb64(l.data); decoded.set(l, u); }
  return u;
}

/** Comprueba que la LUT guardada es coherente (tamaño y datos); si no, `null`. */
export function sanitizeLut(raw: any): LutItem | null {
  if (!raw || typeof raw.data !== "string" || !Number.isInteger(raw.size) || raw.size < MIN_LUT_SIZE || raw.size > MAX_LUT_SIZE) return null;
  if (raw.data.length > 200_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw.data)) return null;
  let n = -1;
  try { n = unb64(raw.data).length; } catch { return null; }
  if (n !== raw.size ** 3 * 3) return null;
  return { name: typeof raw.name === "string" ? raw.name.slice(0, 60) : "LUT", size: raw.size, data: raw.data };
}

export function sanitizeClipLut(raw: any): ClipLut | undefined {
  if (!raw || typeof raw.id !== "string" || !raw.id) return undefined;
  const a = typeof raw.amount === "number" && Number.isFinite(raw.amount) ? Math.min(1, Math.max(0, raw.amount)) : 1;
  return { id: raw.id.slice(0, 100), amount: a };
}

/** Aplica la LUT a píxeles RGBA (interpolación trilineal). `amount` mezcla con el original. */
export function applyLut(px: Uint8ClampedArray, lut: LutItem, amount = 1): void {
  const t = lutBytes(lut), n = lut.size, m = n - 1, nn = n * n;
  const a = Math.min(1, Math.max(0, amount));
  for (let i = 0; i < px.length; i += 4) {
    const fr = (px[i] / 255) * m, fg = (px[i + 1] / 255) * m, fb = (px[i + 2] / 255) * m;
    const r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
    const r1 = r0 < m ? r0 + 1 : r0, g1 = g0 < m ? g0 + 1 : g0, b1 = b0 < m ? b0 + 1 : b0;
    const x = fr - r0, y = fg - g0, z = fb - b0;
    const o000 = (b0 * nn + g0 * n + r0) * 3, o100 = (b0 * nn + g0 * n + r1) * 3, o010 = (b0 * nn + g1 * n + r0) * 3, o110 = (b0 * nn + g1 * n + r1) * 3;
    const o001 = (b1 * nn + g0 * n + r0) * 3, o101 = (b1 * nn + g0 * n + r1) * 3, o011 = (b1 * nn + g1 * n + r0) * 3, o111 = (b1 * nn + g1 * n + r1) * 3;
    for (let c = 0; c < 3; c++) {
      const c00 = t[o000 + c] + (t[o100 + c] - t[o000 + c]) * x, c10 = t[o010 + c] + (t[o110 + c] - t[o010 + c]) * x;
      const c01 = t[o001 + c] + (t[o101 + c] - t[o001 + c]) * x, c11 = t[o011 + c] + (t[o111 + c] - t[o011 + c]) * x;
      const v = (c00 + (c10 - c00) * y) * (1 - z) + (c01 + (c11 - c01) * y) * z;
      px[i + c] = px[i + c] + (v - px[i + c]) * a;
    }
  }
}
