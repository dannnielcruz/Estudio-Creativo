/**
 * Lector mínimo de tipografías TrueType (contornos `glyf`) para incrustarlas en PDF: tabla de caracteres → glifos,
 * anchos y medidas. Acepta colecciones .ttc (extrae la cara pedida como un archivo suelto). No lee CFF/OpenType PostScript.
 */
export interface TTFont {
  /** Archivo sfnt suelto, listo para incrustar (FontFile2). */
  bytes: Uint8Array;
  postScriptName: string;
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  italicAngle: number;
  bbox: [number, number, number, number];
  numGlyphs: number;
  /** false si la licencia (OS/2 fsType) prohíbe incrustarla. */
  embeddable: boolean;
  /** Glifo de un carácter Unicode, o 0 si la tipografía no lo tiene. */
  glyphFor(cp: number): number;
  /** Ancho de avance de un glifo, en unidades de la tipografía. */
  advance(gid: number): number;
}

const MAX_FONT = 24_000_000;

export function parseTrueType(data: Uint8Array, faceIndex = 0): TTFont | null {
  try {
    if (data.length < 12 || data.length > MAX_FONT * 2) return null;
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tag = (o: number) => String.fromCharCode(data[o], data[o + 1], data[o + 2], data[o + 3]);
    let base = 0; const isTtc = tag(0) === "ttcf";
    if (isTtc) { const n = v.getUint32(8); if (faceIndex >= n) return null; base = v.getUint32(12 + faceIndex * 4); }
    const sfnt = v.getUint32(base);
    if (sfnt !== 0x00010000 && tag(base) !== "true") return null; // CFF ("OTTO") y otras: no
    const nt = v.getUint16(base + 4);
    const tables = new Map<string, { off: number; len: number }>();
    for (let i = 0; i < nt; i++) { const e = base + 12 + i * 16; tables.set(tag(e), { off: v.getUint32(e + 8), len: v.getUint32(e + 12) }); }
    for (const t of ["head", "hhea", "hmtx", "maxp", "cmap", "glyf", "loca"]) if (!tables.has(t)) return null;
    const T = (t: string) => tables.get(t)!;
    const head = T("head").off, hhea = T("hhea").off, maxp = T("maxp").off;
    const unitsPerEm = v.getUint16(head + 18) || 1000;
    const bbox: [number, number, number, number] = [v.getInt16(head + 36), v.getInt16(head + 38), v.getInt16(head + 40), v.getInt16(head + 42)];
    const numGlyphs = v.getUint16(maxp + 4);
    const nHM = v.getUint16(hhea + 34);
    const hmtx = T("hmtx").off;
    let fsType = 0, capHeight = 0;
    if (tables.has("OS/2")) { const o = T("OS/2").off; fsType = v.getUint16(o + 8); if (v.getUint16(o) >= 2 && T("OS/2").len >= 90) capHeight = v.getInt16(o + 88); }
    let italicAngle = 0;
    if (tables.has("post")) italicAngle = v.getInt32(T("post").off + 4) / 65536;
    let ps = "Font";
    if (tables.has("name")) {
      const nm = T("name").off, count = v.getUint16(nm + 2), so = nm + v.getUint16(nm + 4);
      for (let i = 0; i < count; i++) {
        const r = nm + 6 + i * 12; if (v.getUint16(r + 6) !== 6) continue;
        const pid = v.getUint16(r), len = v.getUint16(r + 8), off = so + v.getUint16(r + 10); let s = "";
        if (pid === 3 || pid === 0) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(off + k)); else for (let k = 0; k < len; k++) s += String.fromCharCode(data[off + k]);
        if (s) { ps = s.replace(/[^A-Za-z0-9-]/g, ""); break; }
      }
    }
    // cmap: (3,10) formato 12, (3,1) y (0,x) formato 4 / 12
    const cm = T("cmap").off, ncm = v.getUint16(cm + 2);
    let best: { off: number; rank: number } | null = null;
    for (let i = 0; i < ncm; i++) {
      const pid = v.getUint16(cm + 4 + i * 8), eid = v.getUint16(cm + 6 + i * 8), off = cm + v.getUint32(cm + 8 + i * 8);
      const fmt = v.getUint16(off); if (fmt !== 4 && fmt !== 12) continue;
      const rank = pid === 3 && eid === 10 ? 4 : pid === 3 && eid === 1 ? 3 : pid === 0 ? 2 : 0; if (rank && (!best || rank > best.rank)) best = { off, rank };
    }
    if (!best) return null;
    const co = best.off, fmt = v.getUint16(co);
    const glyphFor = (cp: number): number => {
      if (fmt === 12) {
        const n = v.getUint32(co + 12); let lo = 0, hi = n - 1;
        while (lo <= hi) { const mid = (lo + hi) >> 1, g = co + 16 + mid * 12; const s = v.getUint32(g), e = v.getUint32(g + 4); if (cp < s) hi = mid - 1; else if (cp > e) lo = mid + 1; else return v.getUint32(g + 8) + (cp - s); }
        return 0;
      }
      if (cp > 0xffff) return 0;
      const segX2 = v.getUint16(co + 6), ends = co + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let i = 0; i < segX2; i += 2) {
        if (cp > v.getUint16(ends + i)) continue;
        const s = v.getUint16(starts + i); if (cp < s) return 0;
        const ro = v.getUint16(ranges + i), delta = v.getInt16(deltas + i);
        if (ro === 0) return (cp + delta) & 0xffff;
        const gi = v.getUint16(ranges + i + ro + (cp - s) * 2); return gi === 0 ? 0 : (gi + delta) & 0xffff;
      }
      return 0;
    };
    const advance = (gid: number) => v.getUint16(hmtx + Math.min(gid, nHM - 1) * 4);

    // archivo suelto: igual al original si no es colección; si lo es, se reescribe con las tablas de esa cara
    let bytes = data;
    if (isTtc) {
      const list = [...tables.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const dirLen = 12 + list.length * 16; let size = dirLen; for (const [, t] of list) size += (t.len + 3) & ~3;
      const out = new Uint8Array(size); const ov = new DataView(out.buffer);
      ov.setUint32(0, 0x00010000); ov.setUint16(4, list.length);
      let p = 1, es = 0; while (p * 2 <= list.length) { p *= 2; es++; }
      ov.setUint16(6, p * 16); ov.setUint16(8, es); ov.setUint16(10, list.length * 16 - p * 16);
      let at = dirLen;
      list.forEach(([name, t], i) => {
        const e = 12 + i * 16; for (let k = 0; k < 4; k++) out[e + k] = name.charCodeAt(k);
        let sum = 0; const padded = (t.len + 3) & ~3; out.set(data.subarray(t.off, t.off + t.len), at);
        for (let k = 0; k < padded; k += 4) sum = (sum + ov.getUint32(at + k)) >>> 0;
        ov.setUint32(e + 4, sum); ov.setUint32(e + 8, at); ov.setUint32(e + 12, t.len); at += padded;
      });
      bytes = out;
    }
    return { bytes, postScriptName: ps || "Font", unitsPerEm, ascender: v.getInt16(hhea + 4), descender: v.getInt16(hhea + 6), capHeight: capHeight || Math.round(unitsPerEm * 0.7), italicAngle, bbox, numGlyphs, embeddable: (fsType & 0x0002) === 0 && bytes.length <= MAX_FONT, glyphFor, advance };
  } catch { return null; }
}
