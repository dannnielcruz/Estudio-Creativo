/**
 * Tipografías que viajan con el proyecto y las que la persona importa. Al guardar se incluyen las que usa;
 * al abrirlo en un equipo que no las tiene se cargan desde el archivo y se recuerdan en este equipo (para
 * reabrir desde Recientes y para que no se pierdan al volver a guardar).
 */
import { canEmbed, extractFace, faceCount, fontInfo, fontKey, featureFontsUsed, fontsUsed, type FontUse, type ProjectFont, type StudioDocument } from "@estudio/document";
import { create } from "zustand";
import { fontInstalled, useFonts } from "./fonts";
import { desktopFiles } from "./fileio";
import { loadOtFont } from "./otFonts";
import { androidApp, fileName, pickFiles, runningInTauri } from "./platform";
import { useApp } from "./store";

const DB = "estudio-fuentes", STORE = "fonts";
/** Lo que se guarda en este equipo: `imported` marca las que la persona añadió a propósito. */
type Stored = ProjectFont & { imported?: boolean };
/** Caras ya cargadas en esta sesión, con el objeto que dibuja el navegador. */
const registered = new Map<string, FontFace>();

/** Familias importadas, para ofrecer quitarlas. */
export const useImportedFonts = create<{ families: string[] }>(() => ({ families: [] }));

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
const fromProject = (family: string) => [...registered.keys()].some((k) => k.startsWith(`${family.toLowerCase()}|`));

async function register(f: Stored): Promise<void> {
  const key = fontKey(f);
  // Lo importado manda; lo que llegó en un proyecto solo suple lo que este equipo no tiene.
  if (registered.has(key) || (!f.imported && !fromProject(f.family) && installedHere(f.family))) return;
  try {
    const face = new FontFace(f.family, f.bytes.slice().buffer, { weight: f.bold ? "700" : "400", style: f.italic ? "italic" : "normal" });
    await face.load();
    document.fonts.add(face);
    registered.set(key, face);
    useFonts.getState().add(f.family);
  } catch { /* archivo de tipografía que el motor no acepta: el texto usa la de respaldo */ }
}

const all = () => run<Stored[]>("readonly", (s) => s.getAll() as IDBRequest<Stored[]>).catch(() => [] as Stored[]);
const listImported = (stored: Stored[]) => useImportedFonts.setState({ families: [...new Set(stored.filter((f) => f.imported).map((f) => f.family))].sort((a, b) => a.localeCompare(b)) });

/** Al arrancar: deja disponibles las fuentes que la persona importó. */
export async function loadImportedFonts(): Promise<void> {
  const stored = await all();
  for (const f of stored) if (f.imported) await register(f);
  listImported(stored);
}

/** Lee los archivos elegidos y guarda cada cara en este equipo. Devuelve las familias añadidas. */
export async function importFontFiles(files: { name: string; bytes: Uint8Array }[]): Promise<{ added: string[]; rejected: string[] }> {
  const added = new Set<string>(), rejected: string[] = [];
  for (const file of files) {
    let ok = false;
    for (let i = 0; file.bytes.length <= 40_000_000 && i < faceCount(file.bytes); i++) {
      const bytes = extractFace(file.bytes, i), info = bytes && fontInfo(bytes);
      if (!bytes || !info) continue;
      const stored: Stored = { ...info, bytes, imported: true };
      registered.delete(fontKey(info));
      await register(stored);
      if (!registered.has(fontKey(info))) continue;
      try { await run("readwrite", (s) => s.put(stored, fontKey(info))); } catch { /* cuota: vale para esta sesión */ }
      added.add(info.family);
      ok = true;
    }
    if (!ok) rejected.push(file.name);
  }
  listImported(await all());
  return { added: [...added], rejected };
}

const EXTENSIONS = ["ttf", "otf", "ttc", "otc"];
async function chooseFontFiles(): Promise<{ name: string; bytes: Uint8Array }[]> {
  if (!desktopFiles()) return Promise.all((await pickFiles(EXTENSIONS.map((e) => `.${e}`).join(","), true)).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { readFile } = await import("@tauri-apps/plugin-fs");
  // Android filtra por tipo MIME y dejaría las fuentes en gris: sin filtro.
  const picked = await open({ multiple: true, filters: androidApp() ? undefined : [{ name: "Fuentes", extensions: EXTENSIONS }] });
  const paths = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
  return Promise.all(paths.map(async (p) => ({ name: await fileName(p), bytes: await readFile(p) })));
}

/** «Importar fuente…»: elegir archivos, instalarlos en la app y contar qué pasó. */
export async function importFonts(): Promise<void> {
  const toast = useApp.getState().toast;
  try {
    const files = await chooseFontFiles();
    if (!files.length) return;
    const { added, rejected } = await importFontFiles(files);
    if (added.length) toast(`Fuente importada: ${added.join(", ")}.`, "info");
    if (rejected.length) toast(`No se pudo importar ${rejected.join(", ")}: usa un archivo .ttf, .otf o .ttc.`, "error");
  } catch (e) { toast((e as Error).message || "No se pudo importar la fuente.", "error"); }
}

/** Quita una fuente importada de este equipo (los proyectos que ya la llevan dentro la conservan). */
export async function removeImportedFont(family: string): Promise<void> {
  for (const f of await all()) {
    if (!f.imported || f.family !== family) continue;
    const key = fontKey(f), face = registered.get(key);
    if (face) document.fonts.delete(face);
    registered.delete(key);
    await run("readwrite", (s) => s.delete(key)).catch(() => undefined);
  }
  useFonts.getState().remove(family);
  listImported(await all());
}

/** Guarda y carga las tipografías que venían dentro de un proyecto. */
export async function adoptProjectFonts(fonts: ProjectFont[]): Promise<void> {
  for (const f of fonts) {
    try { if (!(await storedFont(f) as Stored | null)?.imported) await run("readwrite", (s) => s.put(f, fontKey(f))); } catch { /* cuota: vale para esta sesión */ }
    await register((await storedFont(f)) ?? f);
  }
}

/** Las cuatro caras posibles de una familia, empezando por la pedida. */
const facesOf = (use: FontUse): FontUse[] => [use, ...[[false, false], [true, false], [false, true], [true, true]].map(([bold, italic]) => ({ family: use.family, bold, italic }))];

/** Antes de dibujar un documento: carga las que este equipo recibió en algún proyecto y no tiene. */
export async function ensureFonts(doc: StudioDocument): Promise<void> {
  for (const use of fontsUsed(doc)) {
    for (const face of facesOf(use)) {
      if (registered.has(fontKey(face))) continue;
      const f = await storedFont(face);
      if (f) await register(f);
    }
  }
  for (const use of featureFontsUsed(doc)) await loadOtFont(use);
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
  const fonts = new Map<string, ProjectFont>(), restricted = new Set<string>();
  for (const use of fontsUsed(doc)) {
    // Sin la cara exacta (p. ej. negrita simulada) viajan las que haya de la familia.
    for (const face of facesOf(use)) {
      const bytes = (await installedFont(face)) ?? (await storedFont(face))?.bytes ?? null;
      if (!bytes) continue;
      if (canEmbed(bytes)) fonts.set(fontKey(face), { ...face, bytes });
      else restricted.add(use.family);
      if (fontKey(face) === fontKey(use)) break;
    }
  }
  return { fonts: [...fonts.values()], restricted: [...restricted] };
}

/** Familias del proyecto que ni este equipo ni el archivo tienen: se verán con otra letra. */
export function missingFonts(doc: StudioDocument): string[] {
  const names = new Set(fontsUsed(doc).map((f) => f.family));
  // Inter viene con la app.
  return [...names].filter((n) => n !== "Inter" && n !== "Inter Variable" && !fromProject(n) && !installedHere(n));
}
