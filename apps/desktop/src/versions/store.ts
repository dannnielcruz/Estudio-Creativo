/**
 * Historial de versiones (ADR 0098): fotos del proyecto en este equipo (IndexedDB), aparte del autoguardado.
 * Cada versión guarda el documento comprimido; las imágenes se guardan una sola vez por contenido y se comparten,
 * así que una versión nueva solo ocupa lo que cambió. Los videos y audios no se copian: viven en `estudio-media`.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import {
  FILE_VERSION, bytesToDataUrl, dataUrlToBytes, pruneAssets, sha256Hex, validateDocument,
  type Asset, type StudioDocument,
} from "@estudio/document";
import { materializeSources } from "../raster";
import { makeThumbnail } from "../render";
import { planPrune } from "./retention";

export type VersionKind = "auto" | "manual" | "save" | "open" | "restore";
export interface VersionInfo {
  id: string;
  docId: string;
  docName: string;
  at: number;
  kind: VersionKind;
  /** Nombre puesto por la persona (versiones manuales). */
  label: string;
  format: number;
  thumb: string;
  width: number;
  height: number;
  /** Huella del contenido: dos versiones iguales no se repiten. */
  key: string;
  /** Bytes propios (documento comprimido) e imágenes que usa, con su tamaño. */
  bytes: number;
  assets: Record<string, { hash: string; size: number; mime: string; width: number; height: number }>;
}
interface VersionRow extends VersionInfo { body: Uint8Array }

const DB = "estudio-versiones", VERSIONS = "versions", BLOBS = "blobs";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(VERSIONS, { keyPath: "id" }).createIndex("docId", "docId");
      req.result.createObjectStore(BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new DOMException("Sin espacio", "QuotaExceededError"));
});
const get = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

/** Las escrituras van de una en una: la limpieza no puede cruzarse con una versión a medias. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

const listeners = new Set<() => void>();
export const onVersionsChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const notify = () => listeners.forEach((f) => f());

// ---------- Tope de disco ----------
const BUDGET_KEY = "estudio.versiones.mb";
export const BUDGET_CHOICES = [256, 512, 1024, 2048];
const tablet = () => /Android|iPad/i.test(navigator.userAgent);
export const budgetMB = (): number => {
  const v = Number(localStorage.getItem(BUDGET_KEY));
  return BUDGET_CHOICES.includes(v) ? v : tablet() ? 512 : 1024;
};
export async function setBudgetMB(mb: number) {
  try { localStorage.setItem(BUDGET_KEY, String(mb)); } catch { /* sin almacenamiento */ }
  await serial(() => prune());
}
/** El tope elegido, sin pasar de la cuarta parte de lo que el equipo deja usar a la app. */
async function budgetBytes(): Promise<number> {
  const chosen = budgetMB() * 1024 * 1024;
  const quota = (await navigator.storage?.estimate?.().catch(() => undefined))?.quota;
  return quota ? Math.min(chosen, quota / 4) : chosen;
}

// ---------- Leer ----------
const info = ({ body: _b, ...rest }: VersionRow): VersionInfo => { void _b; return rest; };

async function rows(db: IDBDatabase, docId?: string): Promise<VersionRow[]> {
  const store = db.transaction(VERSIONS).objectStore(VERSIONS);
  return get((docId ? store.index("docId").getAll(docId) : store.getAll()) as IDBRequest<VersionRow[]>);
}

/** Versiones de un proyecto, de la más nueva a la más antigua. */
export async function listVersions(docId: string): Promise<VersionInfo[]> {
  const db = await openDb();
  try { return (await rows(db, docId)).map(info).sort((a, b) => b.at - a.at); }
  finally { db.close(); }
}

/** Espacio que ocupa el historial (cada imagen compartida cuenta una vez). */
export function usedBytes(list: Pick<VersionInfo, "bytes" | "assets">[]): number {
  const seen = new Map<string, number>();
  let total = 0;
  for (const v of list) { total += v.bytes; for (const a of Object.values(v.assets)) seen.set(a.hash, a.size); }
  for (const s of seen.values()) total += s;
  return total;
}
export async function totalBytes(): Promise<number> {
  const db = await openDb();
  try { return usedBytes(await rows(db)); }
  finally { db.close(); }
}

// ---------- Crear ----------
/** Solo se recuerda la huella: los bytes de una foto grande ocupan demasiado para guardarlos aquí. */
const hashes = new WeakMap<Asset, { hash: string; size: number; mime: string }>();
async function assetBlob(a: Asset) {
  let h = hashes.get(a);
  if (!h) {
    const { bytes, mime } = dataUrlToBytes(a.src);
    h = { hash: await sha256Hex(bytes), size: bytes.length, mime: a.mime || mime };
    hashes.set(a, h);
  }
  return h;
}

/**
 * Guarda una versión del documento. Devuelve `null` si es idéntica a la última (salvo que la pida la persona).
 * Lanza si no cabe ni después de limpiar.
 */
export async function createVersion(input: StudioDocument, kind: VersionKind, label = ""): Promise<VersionInfo | null> {
  await materializeSources(input);
  const doc = pruneAssets(input);
  const assets: VersionInfo["assets"] = {};
  const blobs = new Map<string, Asset>();
  const meta: Record<string, Omit<Asset, "src">> = {};
  for (const a of Object.values(doc.assets)) {
    const b = await assetBlob(a);
    assets[a.id] = { hash: b.hash, size: b.size, mime: b.mime, width: a.width, height: a.height };
    meta[a.id] = { id: a.id, mime: b.mime, width: a.width, height: a.height };
    blobs.set(b.hash, a);
  }
  const raw = strToU8(JSON.stringify({ ...doc, assets: meta }));
  const key = await sha256Hex(strToU8(`${await sha256Hex(raw)}|${Object.values(assets).map((a) => a.hash).sort().join()}`));
  const body = deflateSync(raw, { level: 4 });
  const row: VersionRow = {
    id: `ver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`, docId: doc.id, docName: doc.name, at: Date.now(), kind, label: label.trim().slice(0, 80),
    format: FILE_VERSION, thumb: makeThumbnail(input, 160), width: doc.width, height: doc.height, key, bytes: body.length, assets, body,
  };
  return serial(async () => {
    const write = async (): Promise<VersionInfo | null> => {
      const db = await openDb();
      try {
        if (kind !== "manual") {
          const last = (await rows(db, doc.id)).sort((a, b) => b.at - a.at)[0];
          if (last?.key === key) return null;
        }
        const tx = db.transaction([VERSIONS, BLOBS], "readwrite");
        const finished = done(tx);
        const store = tx.objectStore(BLOBS);
        for (const [hash, asset] of blobs) {
          const req = store.count(hash);
          req.onsuccess = () => { if (!req.result) store.put(new Blob([dataUrlToBytes(asset.src).bytes as BlobPart]), hash); };
        }
        tx.objectStore(VERSIONS).put(row);
        await finished;
        return info(row);
      } finally { db.close(); }
    };
    let out: VersionInfo | null;
    try { out = await write(); }
    catch (e) {
      if ((e as DOMException)?.name !== "QuotaExceededError") throw e;
      await prune(0.5);
      out = await write();
    }
    if (out) { await prune(1, out.id); notify(); }
    return out;
  });
}

// ---------- Abrir una versión ----------
/** Reconstruye el documento de una versión, migrado al formato de esta app si hace falta. */
export async function loadVersion(id: string): Promise<StudioDocument> {
  const db = await openDb();
  try {
    const row = await get(db.transaction(VERSIONS).objectStore(VERSIONS).get(id) as IDBRequest<VersionRow | undefined>);
    if (!row) throw new Error("Esa versión ya no está en este equipo.");
    if (row.format > FILE_VERSION) throw new Error("Esa versión la guardó una app más nueva: actualiza para abrirla.");
    const raw = JSON.parse(strFromU8(inflateSync(row.body))) as { assets: Record<string, Omit<Asset, "src">> };
    const assets: Record<string, Asset> = {};
    for (const [assetId, a] of Object.entries(row.assets)) {
      const blob = await get(db.transaction(BLOBS).objectStore(BLOBS).get(a.hash) as IDBRequest<Blob | undefined>);
      if (!blob) throw new Error("A esa versión le falta una imagen: no se puede abrir completa.");
      assets[assetId] = { ...raw.assets[assetId], src: bytesToDataUrl(new Uint8Array(await blob.arrayBuffer()), a.mime) };
    }
    return validateDocument({ ...raw, assets }, row.format);
  } finally { db.close(); }
}

// ---------- Borrar y limpiar ----------
async function remove(ids: string[]) {
  const db = await openDb();
  try {
    const all = await rows(db);
    const drop = new Set(ids);
    const keep = new Set<string>();
    for (const v of all) if (!drop.has(v.id)) for (const a of Object.values(v.assets)) keep.add(a.hash);
    const tx = db.transaction([VERSIONS, BLOBS], "readwrite");
    const finished = done(tx);
    for (const id of ids) tx.objectStore(VERSIONS).delete(id);
    const keys = tx.objectStore(BLOBS).getAllKeys();
    keys.onsuccess = () => { for (const k of keys.result) if (!keep.has(k as string)) tx.objectStore(BLOBS).delete(k); };
    await finished;
  } finally { db.close(); }
}

async function prune(factor = 1, protect?: string) {
  const db = await openDb();
  let all: VersionRow[];
  try { all = await rows(db); } finally { db.close(); }
  const drop = planPrune(all, { now: Date.now(), budget: (await budgetBytes()) * factor, protect });
  if (drop.length) await remove(drop);
}

export const deleteVersion = (id: string) => serial(async () => { await remove([id]); notify(); });
export const deleteProjectVersions = (docId: string) => serial(async () => {
  const list = await listVersions(docId);
  if (list.length) { await remove(list.map((v) => v.id)); notify(); }
});
