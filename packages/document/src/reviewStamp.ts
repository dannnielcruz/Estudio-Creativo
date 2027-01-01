/** Huella del diseño (sin comentarios, organización ni imágenes) para saber si cambió tras un visto bueno. */
import { validateDocument } from "./project/check";
import { FILE_VERSION } from "./serialize";
import type { StudioDocument } from "./types";

const PIXEL = "data:image/png;base64,";

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.entries(v).filter(([k, x]) => x !== null && x !== undefined && k !== "thumb").sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** Se calcula sobre el documento tal como quedaría al guardarlo y abrirlo, para que sea igual en todos los equipos. */
export function contentStamp(doc: StudioDocument): string {
  const assets = Object.fromEntries(Object.entries(doc.assets).map(([k, a]) => [k, { ...a, src: PIXEL }]));
  const n = validateDocument({ ...doc, assets }, FILE_VERSION);
  const { id: _i, name: _n, review: _r, info: _f, createdAt: _c, updatedAt: _u, assets: _a, ...design } = n;
  const s = canonical(design);
  // Dos FNV-1a de 32 bits con semillas distintas: basta para detectar cambios.
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
