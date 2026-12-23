/** Escribe la resolución (ppp) dentro de un PNG (bloque pHYs) o un JPG (cabecera JFIF), para que al imprimir salga al tamaño elegido. */
import { crc32 } from "./motion-export";

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

export function setPngDensity(png: Uint8Array, dpi: number): Uint8Array {
  const perMetre = Math.round(dpi / 0.0254);
  const body = Uint8Array.from([112, 72, 89, 115, ...u32(perMetre), ...u32(perMetre), 1]); // "pHYs"
  const chunk = concat([Uint8Array.from(u32(9)), body, Uint8Array.from(u32(crc32(body)))]);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let p = 8; p + 8 <= png.length; ) {
    const len = dv.getUint32(p) + 12;
    const type = String.fromCharCode(png[p + 4], png[p + 5], png[p + 6], png[p + 7]);
    if (type !== "pHYs") parts.push(png.subarray(p, p + len));
    if (type === "IHDR") parts.push(chunk);
    p += len;
  }
  return concat(parts);
}

export function setJpegDensity(jpg: Uint8Array, dpi: number): Uint8Array {
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) return jpg;
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  const jfif = jpg[2] === 0xff && jpg[3] === 0xe0 && String.fromCharCode(jpg[6], jpg[7], jpg[8], jpg[9]) === "JFIF";
  if (jfif) {
    const out = jpg.slice();
    out.set([1, d >> 8, d & 255, d >> 8, d & 255], 13);
    return out;
  }
  const app0 = Uint8Array.from([0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 2, 1, d >> 8, d & 255, d >> 8, d & 255, 0, 0]);
  return concat([jpg.subarray(0, 2), app0, jpg.subarray(2)]);
}
