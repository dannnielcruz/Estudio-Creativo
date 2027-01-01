/**
 * Marcas guardadas en este equipo (ADR 0123). Viven en su propia base local, fuera de los proyectos; pasan a otro
 * equipo por archivo. Nada se sube a ningún sitio.
 */
import {
  BRAND_FILE_EXTENSION, MAX_BRAND_FILE, applyBrand, brandOf, linkBrand, parseBrandFile, savedFromDoc, serializeBrandFile, type SavedBrand,
} from "@estudio/document";
import { create } from "zustand";
import { useApp } from "./store";
import { materializeSources } from "./raster";
import { pickFiles, saveFile } from "./platform";

export const useBrands = create<{ brands: SavedBrand[]; loaded: boolean }>(() => ({ brands: [], loaded: false }));

/** Pestaña de Marca, para poder llegar al kit desde el buscador. */
export const useBrandTab = create<{ view: "paleta" | "kit"; open(view: "paleta" | "kit"): void }>((set) => ({ view: "paleta", open: (view) => set({ view }) }));

const STORE = "marcas";
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("estudio-marcas", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { d.close(); resolve(req.result); };
    tx.onabort = tx.onerror = () => { d.close(); reject(tx.error ?? req.error); };
  });
}

export async function refreshBrands() {
  try {
    const all = await run<SavedBrand[]>("readonly", (s) => s.getAll());
    useBrands.setState({ brands: all.sort((a, b) => a.kit.name.localeCompare(b.kit.name, "es")), loaded: true });
  } catch { useBrands.setState({ loaded: true }); }
}

const toast = (m: string, k?: "info" | "error") => useApp.getState().toast(m, k);

async function put(brand: SavedBrand) {
  await run("readwrite", (s) => s.put(brand));
  await refreshBrands();
}

/** Guarda el kit del proyecto como una marca nueva y deja el proyecto enlazado a ella. */
export async function saveAsBrand(): Promise<boolean> {
  const doc = useApp.getState().doc; if (!doc) return false;
  try {
    await materializeSources(doc);
    const saved = savedFromDoc(doc);
    // Dos marcas con el mismo nombre no se distinguirían en la lista.
    const names = new Set(useBrands.getState().brands.map((b) => b.kit.name));
    for (let n = 2; names.has(saved.kit.name); n++) saved.kit.name = `${brandOf(doc).name} (${n})`.slice(0, 80);
    const named = savedFromDoc(doc, { id: saved.id, name: saved.kit.name });
    await put(named);
    useApp.getState().commit("Guardar como marca", (d) => linkBrand({ ...d, brand: { ...brandOf(d), name: named.kit.name } }, { id: named.id, hash: named.hash }));
    toast(`Marca «${named.kit.name}» guardada en este equipo.`);
    return true;
  } catch { toast("No se pudo guardar la marca.", "error"); return false; }
}

/** Lleva lo que hay en el proyecto a la marca guardada de la que salió. Los demás proyectos siguen igual hasta aceptarlo. */
export async function updateSavedBrand(): Promise<boolean> {
  const doc = useApp.getState().doc; const id = doc && brandOf(doc).source?.id; if (!doc || !id) return false;
  try {
    await materializeSources(doc);
    const saved = savedFromDoc(doc, { id });
    await put(saved);
    useApp.getState().commit("Actualizar la marca guardada", (d) => linkBrand(d, { id, hash: saved.hash }));
    toast(`Marca «${saved.kit.name}» actualizada.`);
    return true;
  } catch { toast("No se pudo actualizar la marca.", "error"); return false; }
}

export function applySavedBrand(brand: SavedBrand) {
  const st = useApp.getState();
  if (!st.doc || st.readOnly) { toast("Abre primero un proyecto."); return; }
  st.commit(`Usar la marca ${brand.kit.name}`, (d) => applyBrand(d, brand));
  toast(`El proyecto usa «${brand.kit.name}». Lo que ya estaba dibujado no cambia.`);
}

export async function removeSavedBrand(id: string) {
  await run("readwrite", (s) => s.delete(id));
  await refreshBrands();
}

export async function exportBrandFile(brand: SavedBrand) {
  const file = (brand.kit.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "marca") + "." + BRAND_FILE_EXTENSION;
  try {
    if (await saveFile({ blob: new Blob([serializeBrandFile(brand)], { type: "application/json" }), defaultName: file, filterName: "Marca de Estudio Creativo", extensions: [BRAND_FILE_EXTENSION] }))
      toast("Archivo de marca guardado. Impórtalo en el otro equipo.");
  } catch { toast("No se pudo guardar el archivo de la marca.", "error"); }
}

/** Importar una marca que ya existe aquí la reemplaza; los proyectos abiertos avisan antes de cambiar. */
export async function importBrandFile(file?: File): Promise<boolean> {
  // En Android el selector no entiende extensiones propias: se acepta cualquiera y se comprueba el contenido.
  const picked = file ?? (await pickFiles(/Android/i.test(navigator.userAgent) ? "*/*" : `.${BRAND_FILE_EXTENSION},application/json`))[0];
  if (!picked) return false;
  try {
    if (picked.size > MAX_BRAND_FILE) throw new Error("El archivo de marca pesa más de 60 MB.");
    const brand = parseBrandFile(await picked.text());
    const existed = useBrands.getState().brands.some((b) => b.id === brand.id);
    await put(brand);
    toast(existed ? `Marca «${brand.kit.name}» actualizada desde el archivo.` : `Marca «${brand.kit.name}» añadida.`);
    return true;
  } catch (e) { toast(e instanceof Error ? e.message : "No se pudo leer el archivo de la marca.", "error"); return false; }
}
