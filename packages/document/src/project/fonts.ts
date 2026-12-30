/**
 * Fuentes que viajan dentro del proyecto: qué familias usa un documento, qué licencia permite incluirlas
 * y cómo sacar una sola cara de una colección `.ttc` (el navegador no deja elegir la cara).
 */
export interface FontUse { family: string; bold: boolean; italic: boolean }
export interface ProjectFont extends FontUse { bytes: Uint8Array }

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "-apple-system", "blinkmacsystemfont"]);

/** Primera familia concreta de una lista CSS de tipografías (sin comillas), o null si solo hay genéricas. */
export function primaryFamily(css: string): string | null {
  for (const part of css.split(",")) { const f = part.trim().replace(/^['"]|['"]$/g, ""); if (f && !GENERIC.has(f.toLowerCase())) return f; }
  return null;
}

export const fontKey = (f: FontUse) => `${f.family.toLowerCase()}|${f.bold ? 1 : 0}|${f.italic ? 1 : 0}`;

/** Las caras que necesitan funciones OpenType, para tenerlas listas antes de dibujar o exportar. */
export function featureFontsUsed(doc: object): (FontUse & { features: string })[] {
  const out = new Map<string, FontUse & { features: string }>();
  const walk = (v: unknown, depth: number, base: Record<string, unknown>) => {
    if (depth > 64 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1, base); return; }
    const o = v as Record<string, unknown>;
    // Un tramo hereda de su texto la familia y el estilo que no cambia.
    const own = { ...base, ...o };
    if (typeof o.features === "string" && o.features && typeof own.fontFamily === "string") {
      const family = primaryFamily(own.fontFamily);
      const use = { family: family ?? "", features: o.features, bold: Number(own.weight || own.fontWeight) >= 600 || own.bold === true, italic: own.italic === true };
      if (family) out.set(`${fontKey(use)}|${use.features}`, use);
    }
    const next = typeof o.fontFamily === "string" ? own : base;
    for (const [k, x] of Object.entries(o)) if (k !== "assets") walk(x, depth + 1, next);
  };
  walk(doc, 0, {});
  return [...out.values()];
}

/** Todas las caras que usa un documento, en cualquier modo (capas, vector, UI, video, contenido y marca). */
export function fontsUsed(doc: object): FontUse[] {
  const out = new Map<string, FontUse>();
  const add = (css: unknown, bold: boolean, italic: boolean) => {
    const family = typeof css === "string" ? primaryFamily(css) : null;
    if (!family) return;
    const use = { family, bold, italic };
    out.set(fontKey(use), use);
  };
  const walk = (v: unknown, depth: number) => {
    if (depth > 64 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    const o = v as Record<string, unknown>;
    add(o.fontFamily, o.bold === true || Number(o.fontWeight) >= 600 || Number(o.weight) >= 600, o.italic === true || o.fontStyle === "italic");
    // Un tramo puede cambiar solo la negrita o la cursiva: su cara también viaja.
    if (Array.isArray(o.runs) && typeof o.fontFamily === "string")
      for (const r of o.runs as Record<string, unknown>[]) add(r?.fontFamily ?? o.fontFamily, (r?.bold ?? o.bold) === true, (r?.italic ?? o.italic) === true);
    const kit = o.fonts as Record<string, unknown> | undefined;
    if (kit && typeof kit === "object") { add(kit.heading, false, false); add(kit.heading, true, false); add(kit.body, false, false); }
    for (const [k, x] of Object.entries(o)) if (k !== "assets") walk(x, depth + 1);
  };
  walk(doc, 0);
  return [...out.values()];
}

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** ¿Es un archivo de una sola tipografía TrueType u OpenType? */
export function isSfnt(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const t = tag(b, 0);
  return t === "\u0000\u0001\u0000\u0000" || t === "OTTO" || t === "true";
}

/** Devuelve la cara `index` como archivo independiente; si no es una colección, los bytes tal cual. */
export function extractFace(b: Uint8Array, index = 0): Uint8Array | null {
  try {
    if (tag(b, 0) !== "ttcf") return isSfnt(b) ? b : null;
    const d = view(b);
    if (index >= d.getUint32(8)) return null;
    const start = d.getUint32(12 + index * 4), tables = d.getUint16(start + 4);
    const records = Array.from({ length: tables }, (_, i) => { const at = start + 12 + i * 16; return { at, offset: d.getUint32(at + 8), length: d.getUint32(at + 12) }; });
    if (records.some((r) => r.offset + r.length > b.length)) return null;
    const pad = (n: number) => (n + 3) & ~3;
    const out = new Uint8Array(12 + tables * 16 + records.reduce((s, r) => s + pad(r.length), 0));
    const w = view(out);
    out.set(b.subarray(start, start + 12));
    let data = 12 + tables * 16;
    records.forEach((r, i) => {
      const at = 12 + i * 16;
      out.set(b.subarray(r.at, r.at + 16), at);
      w.setUint32(at + 8, data);
      out.set(b.subarray(r.offset, r.offset + r.length), data);
      data += pad(r.length);
    });
    return out;
  } catch { return null; }
}

/**
 * La licencia declarada en la propia tipografía (OS/2 `fsType`) permite incluirla en un documento que
 * otra persona va a editar: instalable (0) o editable (8). «Restringida» y «solo vista e impresión», no.
 */
export function canEmbed(b: Uint8Array): boolean {
  try {
    const d = view(b), tables = d.getUint16(4);
    for (let i = 0; i < tables; i++) {
      const at = 12 + i * 16;
      if (tag(b, at) !== "OS/2") continue;
      const fsType = d.getUint16(d.getUint32(at + 8) + 8);
      const level = fsType & 0x000f;
      return (level === 0 || (level & 0x0008) !== 0) && (fsType & 0x0200) === 0;
    }
    return true; // sin tabla OS/2 (fuentes antiguas de Mac): no declara restricciones
  } catch { return false; }
}

/** Cuántas caras trae un archivo (las colecciones `.ttc` traen varias). */
export function faceCount(b: Uint8Array): number {
  try { return tag(b, 0) === "ttcf" ? Math.min(view(b).getUint32(8), 64) : 1; } catch { return 0; }
}

/** Familia y estilo que declara una tipografía suelta, o null si no se puede leer. */
export function fontInfo(b: Uint8Array): FontUse | null {
  try {
    if (!isSfnt(b)) return null;
    const d = view(b), tables = new Map<string, number>();
    for (let i = 0; i < d.getUint16(4); i++) { const at = 12 + i * 16; tables.set(tag(b, at), d.getUint32(at + 8)); }
    const name = tables.get("name");
    if (name === undefined) return null;
    const strings = name + d.getUint16(name + 4);
    const found = new Map<number, string>();
    for (let i = 0; i < d.getUint16(name + 2); i++) {
      const r = name + 6 + i * 12, platform = d.getUint16(r), id = d.getUint16(r + 6);
      if ((id !== 1 && id !== 16) || found.has(id) || (platform !== 0 && platform !== 3)) continue;
      const len = d.getUint16(r + 8), off = strings + d.getUint16(r + 10);
      let s = "";
      for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(d.getUint16(off + k));
      if (s.trim()) found.set(id, s.trim());
    }
    const family = (found.get(16) ?? found.get(1))?.replace(/['"|,]/g, "").slice(0, 190);
    if (!family || family.startsWith(".")) return null;
    const os2 = tables.get("OS/2"), head = tables.get("head");
    const sel = os2 !== undefined ? d.getUint16(os2 + 62) : 0, mac = head !== undefined ? d.getUint16(head + 44) : 0;
    return { family, bold: !!(sel & 0x20) || !!(mac & 1), italic: !!(sel & 0x201) || !!(mac & 2) };
  } catch { return null; }
}
