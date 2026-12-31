/**
 * Marcas guardadas (ADR 0123): una copia completa del kit, con sus logotipos, que vive fuera de los proyectos.
 * El proyecto guarda su propia copia y de cuál salió, así que nada cambia hasta que la persona lo acepta.
 */
import { uid } from "../ids";
import type { Asset, StudioDocument } from "../types";
import { brandOf, normalizeBrand, type BrandKit, type BrandSource } from "./brand";

export interface SavedBrand {
  id: string;
  updatedAt: number;
  /** Huella del contenido: igual en cualquier equipo para la misma marca. */
  hash: string;
  kit: Omit<BrandKit, "source">;
  /** Solo los archivos de los logotipos. */
  assets: Record<string, Asset>;
}

/** FNV-1a de 32 bits, suficiente para saber si dos copias de una marca son la misma. */
function fnv(text: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Huella de lo que la persona ve de la marca (no de los ids internos). */
export function brandHash(kit: BrandKit, assets: Record<string, Asset>): string {
  const body = JSON.stringify([
    kit.name,
    kit.colors.map((c) => [c.name, c.value.toLowerCase(), c.role ?? ""]),
    [kit.fonts.heading, kit.fonts.body],
    kit.logos.map((l) => [l.name, l.variant, assets[l.assetId]?.src.length ?? 0, fnv(assets[l.assetId]?.src ?? "")]),
  ]);
  return `${fnv(body).toString(16).padStart(8, "0")}${fnv(body, 0x01234567).toString(16).padStart(8, "0")}`;
}

/** El kit del proyecto como marca guardada. Con `id` se actualiza una existente. */
export function savedFromDoc(doc: StudioDocument, o: { id?: string; name?: string; now?: number } = {}): SavedBrand {
  const { source: _source, ...kit } = brandOf(doc); void _source;
  if (o.name?.trim()) kit.name = o.name.trim().slice(0, 80);
  const assets: Record<string, Asset> = {};
  for (const l of kit.logos) { const a = doc.assets[l.assetId]; if (a) assets[a.id] = a; }
  return { id: o.id ?? uid("marca"), updatedAt: o.now ?? Date.now(), hash: brandHash(kit, assets), kit: structuredClone(kit), assets };
}

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });

/** Pone la marca guardada en el proyecto. Lo ya dibujado no se toca; lo nuevo usa estos colores y tipografías. */
export function applyBrand(doc: StudioDocument, saved: SavedBrand): StudioDocument {
  const assets = { ...doc.assets };
  const logos = saved.kit.logos.flatMap((l) => {
    const a = saved.assets[l.assetId];
    if (!a) return [];
    // Si el proyecto ya usa ese id para otra imagen, el logotipo entra con uno nuevo.
    const clash = assets[a.id] && assets[a.id].src !== a.src;
    const id = clash ? uid("asset") : a.id;
    assets[id] = { ...a, id };
    return [{ ...l, assetId: id }];
  });
  const kit: BrandKit = { ...structuredClone(saved.kit), logos, source: { id: saved.id, hash: saved.hash } };
  return touch({ ...doc, assets, brand: kit });
}

/** Deja anotado de qué marca es el kit (tras guardarla o actualizarla). */
export function linkBrand(doc: StudioDocument, source: BrandSource): StudioDocument {
  return touch({ ...doc, brand: { ...brandOf(doc), source } });
}
export function unlinkBrand(doc: StudioDocument): StudioDocument {
  const { source: _source, ...kit } = brandOf(doc); void _source;
  return touch({ ...doc, brand: kit });
}
/** «Dejar como está»: no volver a avisar de esta versión de la marca guardada. */
export function ignoreBrandUpdate(doc: StudioDocument, hash: string): StudioDocument {
  const source = brandOf(doc).source;
  return source ? linkBrand(doc, { ...source, ignored: hash }) : doc;
}

export interface BrandStatus {
  /** `none` = sin marca guardada; `missing` = viene de una que no está en este equipo. */
  link: "none" | "missing" | "linked";
  /** La marca guardada cambió y el proyecto aún no la ha aceptado ni rechazado. */
  libraryChanged: boolean;
  /** El kit del proyecto ya no es igual a la versión que tomó. */
  projectChanged: boolean;
}

export function brandStatus(doc: StudioDocument, saved: SavedBrand | undefined): BrandStatus {
  const kit = brandOf(doc); const source = kit.source;
  if (!source) return { link: "none", libraryChanged: false, projectChanged: false };
  const mine = brandHash(kit, doc.assets);
  if (!saved) return { link: "missing", libraryChanged: false, projectChanged: mine !== source.hash };
  if (mine === saved.hash) return { link: "linked", libraryChanged: false, projectChanged: false };
  return { link: "linked", libraryChanged: saved.hash !== source.hash && saved.hash !== source.ignored, projectChanged: mine !== source.hash };
}

// ---------- Archivo para pasar la marca a otro equipo ----------

export const BRAND_FILE_EXTENSION = "estudio-marca";
export const MAX_BRAND_FILE = 60 * 1024 * 1024;

export function serializeBrandFile(saved: SavedBrand): string {
  return JSON.stringify({ format: "estudio-marca", version: 1, id: saved.id, updatedAt: saved.updatedAt, kit: saved.kit, assets: saved.assets });
}

const IMAGE_DATA = /^data:image\/(png|jpeg|webp|svg\+xml)[;,]/;

/** Lee un archivo de marca sin fiarse de él: solo imágenes incrustadas y los campos conocidos. */
export function parseBrandFile(text: string): SavedBrand {
  const fail = () => new Error("El archivo no es una marca de Estudio Creativo o está dañado.");
  if (text.length > MAX_BRAND_FILE) throw new Error("El archivo de marca pesa más de 60 MB.");
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw fail(); }
  if (!raw || raw.format !== "estudio-marca" || typeof raw.id !== "string" || !raw.id || raw.id.length > 100) throw fail();
  if (raw.version !== 1) throw new Error("Esta marca se guardó con una versión más nueva de Estudio Creativo. Actualiza la app para abrirla.");
  const assets: Record<string, Asset> = Object.create(null);
  for (const [id, a] of Object.entries<any>(raw.assets && typeof raw.assets === "object" ? raw.assets : {}).slice(0, 12)) {
    if (!a || typeof a.src !== "string" || !IMAGE_DATA.test(a.src) || !/^[\w-]{1,100}$/.test(id) || id === "__proto__") continue;
    const side = (v: unknown) => (typeof v === "number" && v > 0 && v <= 20000 ? v : 512);
    assets[id] = { id, src: a.src, width: side(a.width), height: side(a.height), mime: typeof a.mime === "string" && a.mime.length < 100 ? a.mime : "image/png" };
  }
  const kit = normalizeBrand(raw.kit, assets);
  if (!kit) throw fail();
  delete kit.source;
  const plain = { ...assets };
  return { id: raw.id, updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(), hash: brandHash(kit, plain), kit, assets: plain };
}
