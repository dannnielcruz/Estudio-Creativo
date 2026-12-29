/**
 * Tipografías que viajan con el proyecto. Al guardar se incluyen las que usa; al abrirlo en un equipo que
 * no las tiene se cargan desde el archivo y se recuerdan en este equipo (para reabrir desde Recientes y
 * para que no se pierdan al volver a guardar).
 */
import { canEmbed, extractFace, fontKey, fontsUsed, type FontUse, type ProjectFont, type StudioDocument } from "@estudio/document";
import { fontInstalled, useFonts } from "./fonts";
import { runningInTauri } from "./platform";

const DB = "estudio-fuentes", STORE = "fonts";
/** Caras ya cargadas en esta sesión desde un proyecto. */
const registered = new Set<string>();

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { d.close(); }
}

export async function storedFont(use: FontUse): Promise<ProjectFont | null> {
  try { return (await run<ProjectFont | undefined>("readonly", (s) => s.get(fontKey(use)))) ?? null; }
  catch { return null; }
}

/** ¿La tiene el propio equipo? Las que cargamos desde un proyecto no cuentan. */
function installedHere(family: string): boolean {
  const ctx = document.createElement("canvas").getContext("2d");
  return !!ctx && fontInstalled(family, ctx);
}
const fromProject = (family: string) => [...registered].some((k) => k.startsWith(`${family.toLowerCase()}|`));

async function register(f: ProjectFont): Promise<void> {
  const key = fontKey(f);
  if (registered.has(key) || (!fromProject(f.family) && installedHere(f.family))) return;
  try {
    const face = new FontFace(f.family, f.bytes.slice().buffer, { weight: f.bold ? "700" : "400", style: f.italic ? "italic" : "normal" });
    await face.load();
    document.fonts.add(face);
    registered.add(key);
    useFonts.getState().add(f.family);
  } catch { /* archivo de tipografía que el motor no acepta: el texto usa la de respaldo */ }
}

/** Guarda y carga las tipografías que venían dentro de un proyecto. */
export async function adoptProjectFonts(fonts: ProjectFont[]): Promise<void> {
  for (const f of fonts) {
    try { await run("readwrite", (s) => s.put(f, fontKey(f))); } catch { /* cuota: vale para esta sesión */ }
    await register(f);
  }
}

/** Antes de dibujar un documento: carga las que este equipo recibió en algún proyecto y no tiene. */
export async function ensureFonts(doc: StudioDocument): Promise<void> {
  for (const use of fontsUsed(doc)) {
    if (registered.has(fontKey(use))) continue;
    const f = await storedFont(use);
    if (f) await register(f);
  }
}

/** La cara instalada en este equipo, tal como la entrega la app (escritorio y tablet). */
async function installedFont(use: FontUse): Promise<Uint8Array | null> {
  if (!runningInTauri()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const all = new Uint8Array(await invoke<ArrayBuffer>("font_file", { ...use }));
    if (all.length < 16) return null;
    return extractFace(all.subarray(4), new DataView(all.buffer, all.byteOffset, 4).getUint32(0, true));
  } catch { return null; }
}

/** Tipografías que van dentro del archivo y las que su licencia no deja incluir. */
export async function fontsForSave(doc: StudioDocument): Promise<{ fonts: ProjectFont[]; restricted: string[] }> {
  const fonts: ProjectFont[] = [], restricted = new Set<string>();
  for (const use of fontsUsed(doc)) {
    const local = await installedFont(use);
    const bytes = local ?? (await storedFont(use))?.bytes ?? null;
    if (!bytes) continue;
    if (canEmbed(bytes)) fonts.push({ ...use, bytes });
    else restricted.add(use.family);
  }
  return { fonts, restricted: [...restricted] };
}

/** Familias del proyecto que ni este equipo ni el archivo tienen: se verán con otra letra. */
export function missingFonts(doc: StudioDocument): string[] {
  const names = new Set(fontsUsed(doc).map((f) => f.family));
  // Inter viene con la app.
  return [...names].filter((n) => n !== "Inter" && !fromProject(n) && !installedHere(n));
}
