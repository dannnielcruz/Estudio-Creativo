/**
 * Catálogo de los proyectos de este equipo (ADR 0121): para encontrarlos por cliente, carpeta o etiqueta. Es un
 * índice aparte: organizar no mueve ni renombra ningún archivo. Guarda además lo último visto de sus comentarios,
 * para no perderlos si se abre una copia del archivo que no los traía.
 */
import { newestInfo, type ProjectInfo, type ReviewData, type StudioDocument } from "@estudio/document";
import type { WorkspaceId } from "../workspaces";

export interface CatalogEntry {
  id: string;
  name: string;
  width: number;
  height: number;
  updatedAt: number;
  thumb?: string;
  modes?: WorkspaceId[];
  info?: ProjectInfo;
  review?: ReviewData;
}

const DB = "estudio-catalogo";
const STORE = "proyectos";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Copia en memoria para el buscador, que necesita la lista al instante. */
const cache = new Map<string, CatalogEntry>();
export const cachedCatalog = (): CatalogEntry[] => [...cache.values()];
export async function listCatalog(): Promise<CatalogEntry[]> {
  const all = await run("readonly", (s) => s.getAll() as IDBRequest<CatalogEntry[]>);
  cache.clear();
  for (const e of all) cache.set(e.id, e);
  return all;
}
if (typeof indexedDB !== "undefined") void listCatalog().catch(() => undefined);
export const getEntry = (id: string) => run("readonly", (s) => s.get(id) as IDBRequest<CatalogEntry | undefined>);
export async function putEntry(e: CatalogEntry): Promise<void> {
  await run("readwrite", (s) => s.put(e));
  cache.set(e.id, e);
}
export async function removeEntry(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
  cache.delete(id);
}

/** Se llama al guardar en el equipo. Conserva la miniatura y la organización más nueva. */
export async function noteProject(doc: StudioDocument, extra: Partial<CatalogEntry> = {}): Promise<void> {
  const old = await getEntry(doc.id);
  const info = newestInfo(old?.info, doc.info);
  await putEntry({
    ...old, id: doc.id, name: doc.name, width: doc.width, height: doc.height, updatedAt: Date.now(), ...extra,
    ...(info ? { info } : {}), ...(doc.review ? { review: doc.review } : {}),
  });
}

/** ¿Merece seguir en Proyectos aunque se quite de Recientes? */
export const worthKeeping = (e: CatalogEntry | undefined): boolean =>
  !!(e?.info?.client || e?.info?.folder || e?.info?.tags?.length || e?.review);
