import { record } from "./perf";
import type { WorkspaceId } from "./workspaces";
import { materializeSources } from "./raster";
import { noteProject, removeEntry } from "./projects/catalog";
import { openProject, openProjectText, writeProjectPackage, type StudioDocument } from "@estudio/document";

const DB = "estudio-creativo";
const STORE = "projects";
const RECENTS_KEY = "estudio.recents.v1";

export interface RecentItem {
  id: string; name: string; width: number; height: number; updatedAt: number; thumb?: string;
  /** Modos que usa el proyecto (para el recorrido al pasar el cursor en Inicio). */
  modes?: WorkspaceId[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Copia de seguridad local (autoguardado): el mismo paquete `.estudio`, sin los medios de video
 * (esos viven en su propia base `estudio-media`). Las entradas antiguas (JSON de texto) se siguen leyendo.
 */
export async function saveProject(doc: StudioDocument): Promise<void> {
  await materializeSources(doc);
  const t0 = performance.now();
  const packed = (await writeProjectPackage(doc)).bytes;
  record("autosave:serialize", performance.now() - t0);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(packed, doc.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  // El catálogo de Proyectos es un índice: si falla, el proyecto ya quedó guardado.
  await noteProject(doc).catch(() => undefined);
}

export async function loadProject(id: string): Promise<StudioDocument | null> {
  const db = await openDb();
  const stored = await new Promise<string | Uint8Array | undefined>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result as string | Uint8Array | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!stored) return null;
  return (typeof stored === "string" ? await openProjectText(stored) : await openProject(stored)).doc;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
  });
  db.close();
  setRecents(getRecents().filter((r) => r.id !== id));
  await removeEntry(id).catch(() => undefined);
  // Su historial de versiones se borra con él.
  await (await import("./versions/store")).deleteProjectVersions(id).catch(() => undefined);
}

export function getRecents(): RecentItem[] {
  try { return JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]"); } catch { return []; }
}
export function setRecents(items: RecentItem[]) {
  try { localStorage.setItem(RECENTS_KEY, JSON.stringify(items.slice(0, 24))); } catch { /* cuota */ }
}
export function upsertRecent(item: RecentItem) {
  setRecents([item, ...getRecents().filter((r) => r.id !== item.id)]);
}
