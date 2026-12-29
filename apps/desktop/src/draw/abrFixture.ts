/** Archivos .abr mínimos para las pruebas, con la misma estructura que escribe Photoshop (versiones 2 y 6.2). */
const bytes: (n: number, v: number) => number[] = (n, v) => Array.from({ length: n }, (_, i) => (v >>> (8 * (n - 1 - i))) & 255);
const u8 = (v: number) => [v & 255], u16 = (v: number) => bytes(2, v), u32 = (v: number) => bytes(4, v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const unicode = (s: string) => [...u32(s.length), ...[...s].flatMap((c) => u16(c.charCodeAt(0)))];
const f64 = (v: number) => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v); return [...new Uint8Array(b.buffer)]; };

/** Caja, profundidad y filas (crudas o PackBits con tramos literales). */
function image(w: number, h: number, at: (x: number, y: number) => number, rle: boolean) {
  const rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => at(x, y)));
  const head = [...u32(0), ...u32(0), ...u32(h), ...u32(w), ...u16(8), ...u8(rle ? 1 : 0)];
  if (!rle) return [...head, ...rows.flat()];
  const packed = rows.map((r) => {
    const out: number[] = [];
    for (let i = 0; i < r.length; i += 128) { const part = r.slice(i, i + 128); out.push(part.length - 1, ...part); }
    return out;
  });
  return [...head, ...packed.flatMap((p) => u16(p.length)), ...packed.flat()];
}

export function abrV2(name: string, w: number, h: number, at: (x: number, y: number) => number) {
  const block = [...u32(0), ...u16(40), ...unicode(name), ...u8(1), ...u16(0), ...u16(0), ...u16(h), ...u16(w), ...image(w, h, at, false)];
  return new Uint8Array([...u16(2), ...u16(1), ...u16(2), ...u32(block.length), ...block]);
}

type V = number | boolean | string | { unit: number } | V[] | { [k: string]: V };
const code = (k: string) => (k.length === 4 ? [...u32(0), ...ascii(k)] : [...u32(k.length), ...ascii(k)]);
const object = (o: { [k: string]: V }): number[] => [...unicode(""), ...code("null"), ...u32(Object.keys(o).length), ...Object.entries(o).flatMap(([k, v]) => [...code(k), ...value(v)])];
function value(v: V): number[] {
  if (typeof v === "boolean") return [...ascii("bool"), ...u8(v ? 1 : 0)];
  if (typeof v === "number") return [...ascii("long"), ...u32(v)];
  if (typeof v === "string") return [...ascii("TEXT"), ...unicode(v)];
  if (Array.isArray(v)) return [...ascii("VlLs"), ...u32(v.length), ...v.flatMap(value)];
  if ("unit" in v) return [...ascii("UntF"), ...ascii("#Pxl"), ...f64(v.unit as number)];
  return [...ascii("Objc"), ...object(v as { [k: string]: V })];
}

export interface Preset { name: string; key?: string; diameter: number; spacing: number; angle?: number; roundness?: number; hardness?: number; extra?: { [k: string]: V } }

/** Archivo 6.2: puntas en `samp` (citadas por su clave) y ajustes en `desc`. */
export function abrV6(samples: { key: string; w: number; h: number; at: (x: number, y: number) => number; rle?: boolean }[], presets: Preset[]) {
  const samp = samples.flatMap((s) => {
    const head = [...u8(s.key.length), ...ascii(s.key)];
    const block = [...head, ...new Array(301 - head.length).fill(0), ...image(s.w, s.h, s.at, !!s.rle)];
    return [...u32(block.length), ...block, ...new Array((4 - (block.length % 4)) % 4).fill(0)];
  });
  const desc = [...u32(16), ...object({ Brsh: presets.map((p) => ({
    "Nm  ": p.name,
    Brsh: { Dmtr: { unit: p.diameter }, Spcn: { unit: p.spacing }, Angl: { unit: p.angle ?? 0 }, Rndn: { unit: p.roundness ?? 100 }, ...(p.hardness === undefined ? {} : { Hrdn: { unit: p.hardness } }), ...(p.key ? { sampledData: p.key } : {}) },
    ...p.extra,
  })) })];
  const section = (name: string, data: number[]) => [...ascii("8BIM"), ...ascii(name), ...u32(data.length), ...data];
  return new Uint8Array([...u16(6), ...u16(2), ...section("samp", samp), ...section("desc", desc)]);
}
