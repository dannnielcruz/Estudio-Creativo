/**
 * Lector de pinceles de Photoshop (.abr). Puro (sin DOM). Versiones 1 y 2 (antiguas) y 6, 7 y 10 (secciones 8BIM:
 * `samp` trae las imágenes de las puntas y `desc` los ajustes). Lo que nuestro motor no sabe reproducir se anota en
 * `lost` para decirlo al importar, en vez de fingir que el pincel quedó igual.
 */

export interface AbrBrush {
  name: string;
  /** Imagen de la punta: 255 = pinta, 0 = nada. Los pinceles redondos calculados no traen. */
  image?: { width: number; height: number; alpha: Uint8Array };
  diameter?: number;
  /** % del tamaño. */
  spacing?: number;
  /** Grados, como en Photoshop (contra el reloj). */
  angle?: number;
  /** % (100 = redondo). */
  roundness?: number;
  hardness?: number;
  flipX?: boolean;
  flipY?: boolean;
  pressureSize?: boolean;
  pressureOpacity?: boolean;
  /** Dispersión aproximada, 0..100. */
  scatter?: number;
  /** Ajustes del archivo que no se reproducen. */
  lost: string[];
}
export interface AbrFile { brushes: AbrBrush[]; /** Puntas que no se pudieron leer. */ skipped: number }

export class AbrError extends Error {}

const MAX_SIDE = 8192;
const MAX_TOTAL = 160 * 1024 * 1024;
const MAX_BRUSHES = 600;

class Reader {
  pos = 0;
  private view: DataView;
  constructor(readonly bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  get left() { return this.bytes.length - this.pos; }
  private take(n: number) { if (n < 0 || n > this.left) throw new AbrError("El archivo está cortado."); const at = this.pos; this.pos += n; return at; }
  u8() { return this.view.getUint8(this.take(1)); }
  u16() { return this.view.getUint16(this.take(2)); }
  i16() { return this.view.getInt16(this.take(2)); }
  u32() { return this.view.getUint32(this.take(4)); }
  i32() { return this.view.getInt32(this.take(4)); }
  f64() { return this.view.getFloat64(this.take(8)); }
  skip(n: number) { this.take(n); }
  slice(n: number) { const at = this.take(n); return this.bytes.subarray(at, at + n); }
  ascii(n: number) { return String.fromCharCode(...this.slice(n)); }
  /** Texto UTF-16 con su longitud delante. */
  unicode() {
    const n = this.u32(); let out = "";
    if (n * 2 > this.left) throw new AbrError("El archivo está cortado.");
    for (let i = 0; i < n; i++) { const c = this.u16(); if (c) out += String.fromCharCode(c); }
    return out;
  }
}

/** Filas comprimidas con PackBits (la compresión 1 de Photoshop). */
function unpack(src: Uint8Array, out: Uint8Array, at: number, length: number) {
  let i = 0, o = 0;
  while (i < src.length && o < length) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { for (let k = 0; k <= n && i < src.length && o < length; k++) out[at + o++] = src[i++]; }
    else if (n !== -128) { const v = src[i++]; for (let k = 0; k <= -n && o < length; k++) out[at + o++] = v; }
  }
}

/** Caja, profundidad, compresión e imagen: igual en las versiones antiguas y nuevas. */
function readImage(r: Reader, budget: { left: number }) {
  const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32();
  const depth = r.u16(), compression = r.u8();
  const width = right - left, height = bottom - top;
  if (width <= 0 || height <= 0 || width > MAX_SIDE || height > MAX_SIDE || (depth !== 8 && depth !== 16) || compression > 1) throw new AbrError("Punta no reconocida.");
  const bpp = depth / 8, row = width * bpp;
  budget.left -= row * height;
  if (budget.left < 0) throw new AbrError("El archivo tiene demasiados datos de imagen.");
  const raw = new Uint8Array(row * height);
  if (compression === 0) raw.set(r.slice(row * height));
  else {
    const lengths = Array.from({ length: height }, () => r.u16());
    lengths.forEach((n, y) => unpack(r.slice(n), raw, y * row, row));
  }
  // Con 16 bits basta el byte alto para una punta.
  const alpha = bpp === 1 ? raw : Uint8Array.from({ length: width * height }, (_, i) => raw[i * 2]);
  return { width, height, alpha };
}

function readOld(r: Reader, version: number): AbrFile {
  const count = r.u16(); const budget = { left: MAX_TOTAL };
  const brushes: AbrBrush[] = []; let skipped = 0;
  for (let i = 0; i < count && i < MAX_BRUSHES && r.left >= 6; i++) {
    const type = r.u16(), size = r.u32();
    const block = new Reader(r.slice(size));
    try {
      block.u32(); // varios
      const spacing = block.u16();
      if (type === 1) {
        const diameter = block.u16(), roundness = block.u16(), angle = block.i16(), hardness = block.u16();
        brushes.push({ name: `Pincel ${i + 1}`, diameter, roundness, angle, hardness, spacing, lost: [] });
      } else if (type === 2) {
        const name = version === 2 ? block.unicode() : "";
        block.skip(1 + 8); // suavizado y caja corta
        brushes.push({ name: name || `Pincel ${i + 1}`, image: readImage(block, budget), spacing, lost: [] });
      } else skipped++;
    } catch { skipped++; }
  }
  return { brushes, skipped };
}

/* ---------- Descriptor de Photoshop (sección `desc`) ---------- */

type Value = number | string | boolean | null | Value[] | { [k: string]: Value };
export type Descriptor = { [k: string]: Value };

const key = (r: Reader) => r.ascii(r.u32() || 4);

function value(r: Reader, type: string, depth: number): Value {
  if (depth > 40) throw new AbrError("Ajustes demasiado anidados.");
  switch (type) {
    case "Objc": case "GlbO": return object(r, depth + 1);
    case "VlLs": { const n = r.u32(); if (n * 4 > r.left) throw new AbrError("Lista rota."); return Array.from({ length: n }, () => value(r, r.ascii(4), depth + 1)); }
    case "doub": return r.f64();
    case "UntF": r.skip(4); return r.f64();
    case "TEXT": return r.unicode();
    case "enum": key(r); return key(r);
    case "long": return r.i32();
    case "comp": return r.u32() * 2 ** 32 + r.u32();
    case "bool": return r.u8() !== 0;
    case "type": case "GlbC": r.unicode(); key(r); return null;
    case "tdta": case "alis": r.skip(r.u32()); return null;
    default: throw new AbrError(`Ajuste desconocido (${type}).`);
  }
}
function object(r: Reader, depth: number): Descriptor {
  r.unicode(); key(r);
  const n = r.u32();
  if (n * 8 > r.left) throw new AbrError("Ajustes rotos.");
  const out: Descriptor = Object.create(null);
  for (let i = 0; i < n; i++) { const k = key(r).trim(); out[k] = value(r, r.ascii(4), depth + 1); }
  return out;
}

const obj = (v: Value | undefined): Descriptor | undefined => (v && typeof v === "object" && !Array.isArray(v) ? v : undefined);
const num = (v: Value | undefined): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** Control «presión del lápiz» en las dinámicas de Photoshop. */
const PEN_PRESSURE = 2;

/** Ajustes de un preajuste de Photoshop → los nuestros, con la lista de lo que se pierde. */
export function settingsOf(preset: Descriptor): Omit<AbrBrush, "image"> & { sampled?: string } {
  const tip = obj(preset.Brsh) ?? {};
  const lost: string[] = [];
  const on = (k: string) => preset[k] === true;
  const control = (k: string) => num(obj(preset[k])?.bVTy);
  const jitter = (k: string) => num(obj(preset[k])?.jitter) ?? 0;
  if (on("useTipDynamics") && (jitter("szVr") || jitter("angleDynamics") || jitter("roundnessDynamics") || (control("angleDynamics") ?? 0) > 0)) lost.push("variación de tamaño, ángulo o redondez");
  if (on("useTexture")) lost.push("textura del pincel");
  if (obj(preset.dualBrush)?.useDualBrush === true) lost.push("pincel doble");
  if (on("useColorDynamics")) lost.push("variación de color");
  if (on("usePaintDynamics") && (jitter("opVr") || jitter("prVr"))) lost.push("variación de opacidad y flujo");
  if (on("Wtdg")) lost.push("bordes húmedos");
  if (on("Nose")) lost.push("ruido");
  if (on("Rpt")) lost.push("aerógrafo (acumular al detenerse)");
  let scatter: number | undefined;
  if (on("useScatter")) {
    scatter = Math.min(100, Math.round((num(obj(preset.scatterDynamics)?.jitter) ?? 0) / 4));
    lost.push("dispersión exacta (se aproxima)");
  }
  return {
    name: typeof preset.Nm === "string" ? preset.Nm.replace(/^\$\$\$[^=]*=/, "") : "",
    diameter: num(tip.Dmtr), spacing: tip.Intr === false ? undefined : num(tip.Spcn), angle: num(tip.Angl), roundness: num(tip.Rndn), hardness: num(tip.Hrdn),
    flipX: tip.flipX === true, flipY: tip.flipY === true,
    pressureSize: on("useTipDynamics") && control("szVr") === PEN_PRESSURE,
    pressureOpacity: on("usePaintDynamics") && control("opVr") === PEN_PRESSURE,
    scatter, lost,
    sampled: typeof tip.sampledData === "string" ? tip.sampledData : undefined,
  };
}

function readDescriptorSection(data: Uint8Array): Descriptor[] {
  const r = new Reader(data);
  r.u32(); // versión del descriptor (16)
  const list = object(r, 0).Brsh;
  return Array.isArray(list) ? list.map((v) => obj(v)).filter((v): v is Descriptor => !!v) : [];
}

/** Puntas de la sección `samp`, con la clave con la que las citan los ajustes. */
function readSamples(data: Uint8Array, subversion: number, budget: { left: number }) {
  const r = new Reader(data);
  const out: { key: string; image?: ReturnType<typeof readImage> }[] = [];
  while (r.left > 4 && out.length < MAX_BRUSHES) {
    const size = r.u32();
    if (!size || size > r.left) break;
    const block = new Reader(r.slice(size));
    r.skip(Math.min(r.left, (4 - (size % 4)) % 4));
    let id = "";
    try {
      id = block.ascii(block.u8());
      // Después de la clave hay datos de Photoshop sin uso aquí: el tramo mide distinto en cada subversión.
      block.pos = subversion === 1 ? 47 : 301;
      out.push({ key: id, image: readImage(block, budget) });
    } catch { out.push({ key: id }); }
  }
  return out;
}

function readNew(r: Reader): AbrFile {
  const subversion = r.u16();
  if (subversion !== 1 && subversion !== 2) throw new AbrError(`Esta variante de .abr (6.${subversion}) no se reconoce.`);
  let samp: Uint8Array | undefined, desc: Uint8Array | undefined, patterns = false;
  while (r.left >= 12) {
    if (r.ascii(4) !== "8BIM") break;
    const name = r.ascii(4), length = r.u32();
    const data = r.slice(Math.min(length, r.left));
    if (name === "samp") samp = data; else if (name === "desc") desc = data; else if (name === "patt" && length > 0) patterns = true;
  }
  const samples = samp ? readSamples(samp, subversion, { left: MAX_TOTAL }) : [];
  let presets: ReturnType<typeof settingsOf>[] = [];
  let unreadable = false;
  if (desc) { try { presets = readDescriptorSection(desc).slice(0, MAX_BRUSHES).map(settingsOf); } catch { unreadable = true; } }
  const brushes: AbrBrush[] = []; let skipped = 0;
  const used = new Set<string>();
  for (const { sampled, ...p } of presets) {
    const s = sampled ? samples.find((x) => x.key === sampled) : undefined;
    if (sampled && !s?.image) { skipped++; continue; }
    if (s) used.add(s.key);
    brushes.push({ ...p, name: p.name || `Pincel ${brushes.length + 1}`, ...(s?.image ? { image: s.image } : {}) });
  }
  // Puntas sin preajuste (archivos sin ajustes, o ilegibles): se importan con valores normales.
  if (!presets.length) for (const s of samples) {
    if (!s.image) { skipped++; continue; }
    if (used.has(s.key)) continue;
    brushes.push({ name: `Pincel ${brushes.length + 1}`, image: s.image, lost: unreadable || patterns ? ["los ajustes del pincel (solo se trajo la forma)"] : [] });
  }
  return { brushes: brushes.slice(0, MAX_BRUSHES), skipped };
}

export function parseAbr(bytes: Uint8Array): AbrFile {
  const r = new Reader(bytes);
  if (r.left < 4) throw new AbrError("El archivo está vacío.");
  const version = r.u16();
  let out: AbrFile;
  if (version === 1 || version === 2) out = readOld(r, version);
  else if (version === 6 || version === 7 || version === 10) out = readNew(r);
  else throw new AbrError("No es un archivo de pinceles de Photoshop (.abr).");
  if (!out.brushes.length) throw new AbrError("No se encontró ningún pincel que se pueda leer en este archivo.");
  return out;
}
