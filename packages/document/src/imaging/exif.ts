import { crc32 } from "../motion-export";

/**
 * Datos de cámara (EXIF) para exportar en lote: se leen del original (JPEG, PNG, WebP, TIFF y los RAW basados
 * en TIFF), se filtran y se escriben en la copia. El XMP y las notas del fabricante no se copian nunca: pueden
 * repetir la ubicación por otro lado.
 */
export interface ExifTag { tag: number; type: number; count: number; data: Uint8Array }
export interface ExifData { little: boolean; ifd0: ExifTag[]; exif: ExifTag[]; gps: ExifTag[] }

const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
const EXIF_POINTER = 0x8769, GPS_POINTER = 0x8825;
/** De la primera sección solo se copia lo que describe la toma y la autoría (nada de la estructura de la imagen). */
const KEEP_IFD0 = new Set([0x010e, 0x010f, 0x0110, 0x011a, 0x011b, 0x0128, 0x0131, 0x0132, 0x013b, 0x8298]);
/** Fuera de la sección EXIF: notas del fabricante, índice de interoperabilidad y tamaño (se escribe el nuevo). */
const DROP_EXIF = new Set([0x927c, 0xa005, 0xa002, 0xa003, 0xea1c, 0xea1d]);

/** Lee un bloque TIFF (cabecera `II`/`MM` más directorios). Devuelve null si no es legible. */
export function readTiffExif(b: Uint8Array): ExifData | null {
  if (b.length < 8) return null;
  const little = b[0] === 0x49 && b[1] === 0x49;
  if (!little && !(b[0] === 0x4d && b[1] === 0x4d)) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => v.getUint16(o, little), u32 = (o: number) => v.getUint32(o, little);
  // 42 = TIFF; los demás son los de Olympus (ORF) y Panasonic (RW2).
  if (![42, 0x4f52, 0x5352, 0x55].includes(u16(2))) return null;
  const dir = (at: number): ExifTag[] => {
    if (at < 8 || at + 2 > b.length) return [];
    const n = u16(at), out: ExifTag[] = [];
    for (let i = 0; i < n && i < 512; i++) {
      const e = at + 2 + i * 12;
      if (e + 12 > b.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const size = (SIZES[type] ?? 0) * count;
      if (!size || size > 65536) continue;
      const from = size <= 4 ? e + 8 : u32(e + 8);
      if (from + size > b.length) continue;
      out.push({ tag, type, count, data: b.slice(from, from + size) });
    }
    return out;
  };
  const first = dir(u32(4));
  const pointer = (tag: number) => {
    const t = first.find((x) => x.tag === tag);
    if (!t || t.data.length < 4) return 0;
    return new DataView(t.data.buffer, t.data.byteOffset).getUint32(0, little);
  };
  const data: ExifData = { little, ifd0: first.filter((t) => t.tag !== EXIF_POINTER && t.tag !== GPS_POINTER), exif: dir(pointer(EXIF_POINTER)), gps: dir(pointer(GPS_POINTER)) };
  return data.ifd0.length || data.exif.length || data.gps.length ? data : null;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const startsExif = (b: Uint8Array, at: number) => ascii(b, at, 4) === "Exif" && b[at + 4] === 0 && b[at + 5] === 0;

/** Busca el EXIF dentro de un archivo de imagen, sea cual sea su contenedor. */
export function readExif(b: Uint8Array): ExifData | null {
  if (b.length < 12) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let at = 2; at + 4 <= b.length && b[at] === 0xff; ) {
      const marker = b[at + 1], len = v.getUint16(at + 2);
      if (marker === 0xda || len < 2) break;
      if (marker === 0xe1 && startsExif(b, at + 4)) return readTiffExif(b.subarray(at + 10, at + 2 + len));
      at += 2 + len;
    }
    return null;
  }
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") {
    for (let at = 8; at + 12 <= b.length; ) {
      const len = v.getUint32(at), type = ascii(b, at + 4, 4);
      if (type === "eXIf") return readTiffExif(b.subarray(at + 8, at + 8 + len));
      if (type === "IEND") break;
      at += 12 + len;
    }
    return null;
  }
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") {
    for (let at = 12; at + 8 <= b.length; ) {
      const len = v.getUint32(at + 4, true);
      if (ascii(b, at, 4) === "EXIF") return readTiffExif(b.subarray(at + 8 + (startsExif(b, at + 8) ? 6 : 0), at + 8 + len));
      at += 8 + len + (len & 1);
    }
    return null;
  }
  const direct = readTiffExif(b);
  if (direct) return direct;
  // RAF y otros RAW llevan dentro un JPEG con su EXIF.
  const end = Math.min(b.length - 16, 4 * 1024 * 1024);
  for (let at = 0; at < end; at++) if (b[at] === 0x45 && startsExif(b, at)) { const r = readTiffExif(b.subarray(at + 6, at + 6 + 65536)); if (r) return r; }
  return null;
}

/** Texto de una etiqueta ASCII. */
export const tagText = (t: ExifTag | undefined) => (t ? new TextDecoder().decode(t.data).replace(/\0.*$/s, "").trim() : "");

/** Fecha de la toma como AAAA-MM-DD, si la trae. */
export function exifDate(x: ExifData | null): string | null {
  const raw = tagText(x?.exif.find((t) => t.tag === 0x9003)) || tagText(x?.ifd0.find((t) => t.tag === 0x0132));
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(raw);
  return m && m[1] !== "0000" ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function longTag(tag: number, value: number, little: boolean): ExifTag {
  const data = new Uint8Array(4);
  new DataView(data.buffer).setUint32(0, value, little);
  return { tag, type: 4, count: 1, data };
}

/**
 * Bloque TIFF para la copia. La orientación no se copia (la imagen ya sale girada), las miniaturas tampoco
 * (mostrarían la foto sin marca de agua) y la ubicación solo si `location` es true.
 */
export function buildExif(x: ExifData, o: { location: boolean; width: number; height: number }): Uint8Array {
  const le = x.little;
  const ifd0 = x.ifd0.filter((t) => KEEP_IFD0.has(t.tag));
  const exif = [...x.exif.filter((t) => !DROP_EXIF.has(t.tag)), longTag(0xa002, o.width, le), longTag(0xa003, o.height, le)];
  const gps = o.location ? x.gps : [];
  const size = (tags: ExifTag[]) => 2 + tags.length * 12 + 4 + tags.reduce((s, t) => s + (t.data.length > 4 ? t.data.length + (t.data.length & 1) : 0), 0);
  const pointers = 1 + (gps.length ? 1 : 0);
  const exifAt = 8 + size(ifd0) + pointers * 12;
  const gpsAt = exifAt + size(exif);
  const out = new Uint8Array(gps.length ? gpsAt + size(gps) : gpsAt);
  const v = new DataView(out.buffer);
  out.set(le ? [0x49, 0x49] : [0x4d, 0x4d]);
  v.setUint16(2, 42, le); v.setUint32(4, 8, le);
  const write = (at: number, tags: ExifTag[]) => {
    const sorted = [...tags].sort((a, b) => a.tag - b.tag);
    v.setUint16(at, sorted.length, le);
    let extra = at + 2 + sorted.length * 12 + 4;
    sorted.forEach((t, i) => {
      const e = at + 2 + i * 12;
      v.setUint16(e, t.tag, le); v.setUint16(e + 2, t.type, le); v.setUint32(e + 4, t.count, le);
      if (t.data.length <= 4) out.set(t.data, e + 8);
      else { v.setUint32(e + 8, extra, le); out.set(t.data, extra); extra += t.data.length + (t.data.length & 1); }
    });
  };
  write(8, [...ifd0, longTag(EXIF_POINTER, exifAt, le), ...(gps.length ? [longTag(GPS_POINTER, gpsAt, le)] : [])]);
  write(exifAt, exif);
  if (gps.length) write(gpsAt, gps);
  return out;
}

/** Datos mínimos a partir de lo que informa LibRaw, para los RAW cuyo EXIF no se puede leer (CR3). */
export function exifFromShot(s: { make: string; model: string; lens: string; iso: number; shutter: number; aperture: number; focal: number }): ExifData {
  const enc = new TextEncoder();
  const str = (tag: number, v: string): ExifTag[] => { if (!v) return []; const d = enc.encode(v + "\0"); return [{ tag, type: 2, count: d.length, data: d }]; };
  const rat = (tag: number, num: number, den: number): ExifTag[] => {
    if (!(num > 0)) return [];
    const d = new Uint8Array(8), v = new DataView(d.buffer);
    v.setUint32(0, Math.round(num), true); v.setUint32(4, den, true);
    return [{ tag, type: 5, count: 1, data: d }];
  };
  const iso = new Uint8Array(2); new DataView(iso.buffer).setUint16(0, Math.min(65535, Math.round(s.iso)), true);
  const shutter = s.shutter > 0 && s.shutter < 1 ? rat(0x829a, 1, Math.round(1 / s.shutter)) : rat(0x829a, s.shutter * 1000, 1000);
  return {
    little: true, ifd0: [...str(0x010f, s.make), ...str(0x0110, s.model)], gps: [],
    exif: [...shutter, ...rat(0x829d, s.aperture * 100, 100), ...(s.iso > 0 ? [{ tag: 0x8827, type: 3, count: 1, data: iso }] : []), ...rat(0x920a, s.focal * 100, 100), ...str(0xa434, s.lens)],
  };
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const fourcc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** Escribe el bloque en un JPEG, PNG o WebP recién codificado. Devuelve null si el formato no lo admite. */
export function embedExif(image: Uint8Array, tiff: Uint8Array, width: number, height: number): Uint8Array | null {
  const v = new DataView(image.buffer, image.byteOffset, image.byteLength);
  if (image[0] === 0xff && image[1] === 0xd8) {
    if (tiff.length + 8 > 65535) return null;
    const head = new Uint8Array(10);
    head.set([0xff, 0xe1, (tiff.length + 8) >> 8, (tiff.length + 8) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    const at = image[2] === 0xff && image[3] === 0xe0 ? 4 + v.getUint16(4) : 2;
    return concat([image.subarray(0, at), head, tiff, image.subarray(at)]);
  }
  if (image[0] === 0x89 && ascii(image, 1, 3) === "PNG") {
    const chunk = new Uint8Array(12 + tiff.length), c = new DataView(chunk.buffer);
    c.setUint32(0, tiff.length); chunk.set(fourcc("eXIf"), 4); chunk.set(tiff, 8);
    c.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
    return concat([image.subarray(0, 33), chunk, image.subarray(33)]);
  }
  if (ascii(image, 0, 4) === "RIFF" && ascii(image, 8, 4) === "WEBP") {
    const chunk = new Uint8Array(8 + tiff.length + (tiff.length & 1));
    chunk.set(fourcc("EXIF")); new DataView(chunk.buffer).setUint32(4, tiff.length, true); chunk.set(tiff, 8);
    let body = image.subarray(12);
    if (ascii(body, 0, 4) === "VP8X") { body = body.slice(); body[8] |= 0x08; }
    else {
      // Un WebP sencillo necesita la cabecera extendida para admitir metadatos.
      const x = new Uint8Array(18), d = new DataView(x.buffer);
      x.set(fourcc("VP8X")); d.setUint32(4, 10, true);
      const alpha = ascii(body, 0, 4) === "VP8L" && (body[12] & 0x10) !== 0;
      x[8] = 0x08 | (alpha ? 0x10 : 0);
      for (let i = 0; i < 3; i++) { x[12 + i] = ((width - 1) >> (8 * i)) & 255; x[15 + i] = ((height - 1) >> (8 * i)) & 255; }
      body = concat([x, body]);
    }
    const out = concat([image.subarray(0, 12), body, chunk]);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    return out;
  }
  return null;
}
