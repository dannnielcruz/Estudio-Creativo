import { measure } from "./perf";
import { parseDocument, serializeDocument, type StudioDocument } from "@estudio/document";

const DB = "estudio-creativo";
const STORE = "projects";
const RECENTS_KEY = "estudio.recents.v1";

export interface RecentItem {
  id: string; name: string; width: number; height: number; updatedAt: number; thumb?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(doc: StudioDocument): Promise<void> {
  const text = measure("autosave:serialize", () => serializeDocument(doc));
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(text, doc.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadProject(id: string): Promise<StudioDocument | null> {
  const db = await openDb();
  const text = await new Promise<string | undefined>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result as string | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return text ? parseDocument(text) : null;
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
