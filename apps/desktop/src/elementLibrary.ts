/**
 * Biblioteca de elementos de este equipo: capas guardadas (logos, adornos, textos con estilo…) que se pueden poner
 * en cualquier proyecto. Vive en su propia base local; no se sube a ningún sitio.
 */
import { extractLayers, insertLayers, remapPackage, uid, type LayerPackage, type StudioDocument } from "@estudio/document";
import { create } from "zustand";
import { selectedLayerIds, useApp } from "./store";
import { createCanvas, ensureAssets, layerBounds, renderLayers } from "./render";
import { materializeSources } from "./raster";

export interface LibraryItem { id: string; name: string; createdAt: number; thumb: string; pkg: LayerPackage }

export type LibraryTab = "listos" | "mios";
export const useLibrary = create<{ open: boolean; tab: LibraryTab; items: LibraryItem[]; show(open: boolean, tab?: LibraryTab): void }>((set) => ({
  open: false, tab: "mios", items: [],
  show: (open, tab) => { set({ open, ...(tab ? { tab } : {}) }); if (open) void refresh(); },
}));

const STORE = "items";
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("estudio-biblioteca", 1);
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

async function refresh() {
  const items = (await run<LibraryItem[]>("readonly", (s) => s.getAll())).sort((a, b) => b.createdAt - a.createdAt);
  useLibrary.setState({ items });
}

/** Caja que ocupan las capas, en coordenadas del documento. */
function union(layers: StudioDocument["layers"]) {
  const boxes = layers.map(layerBounds);
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

function thumbnail(doc: StudioDocument, layers: StudioDocument["layers"]): string {
  const b = union(layers), k = 160 / Math.max(1, b.width, b.height);
  const c = createCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k); ctx.translate(-b.x, -b.y);
  renderLayers(ctx, { ...doc, layers: layers.map((l) => ({ ...l, visible: true })) }, { allLayers: doc.layers });
  return c.toDataURL("image/png");
}

/** Guarda las capas seleccionadas como un elemento de la biblioteca. */
export async function saveToLibrary(): Promise<boolean> {
  const st = useApp.getState(), doc = st.doc, ids = selectedLayerIds(st);
  if (!doc || !ids.length) { st.toast("Selecciona primero las capas que quieres guardar.", "info"); return false; }
  try {
    await materializeSources(doc);
    const pkg = extractLayers(doc, ids);
    const name = pkg.layers.length === 1 ? pkg.layers[0].name : `${pkg.layers.length} capas`;
    await run("readwrite", (s) => s.put({ id: uid("elem"), name, createdAt: Date.now(), thumb: thumbnail(doc, pkg.layers), pkg } satisfies LibraryItem));
    await refresh();
    st.toast(`«${name}» guardado en la biblioteca.`);
    return true;
  } catch { st.toast("No se pudo guardar en la biblioteca.", "error"); return false; }
}

/** Pone una copia del elemento en el proyecto abierto; si cae fuera del lienzo, la centra. */
export async function insertFromLibrary(item: LibraryItem): Promise<boolean> {
  const st = useApp.getState(), doc = st.doc;
  if (!doc || st.readOnly) { st.toast("Abre primero un proyecto.", "info"); return false; }
  let pkg = remapPackage(item.pkg);
  await ensureAssets(insertLayers(doc, pkg));
  const b = union(pkg.layers);
  if (b.x < 0 || b.y < 0 || b.x + b.width > doc.width || b.y + b.height > doc.height) {
    const dx = Math.round((doc.width - b.width) / 2 - b.x), dy = Math.round((doc.height - b.height) / 2 - b.y);
    pkg = { ...pkg, layers: pkg.layers.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })) };
  }
  st.commit("Insertar de la biblioteca", (d) => insertLayers(d, pkg));
  useApp.getState().setLayerSel(pkg.layers.map((l) => l.id));
  return true;
}

export async function renameLibraryItem(item: LibraryItem, name: string) {
  const n = name.trim().slice(0, 80);
  if (!n || n === item.name) return;
  await run("readwrite", (s) => s.put({ ...item, name: n }));
  await refresh();
}

export async function removeFromLibrary(id: string) {
  await run("readwrite", (s) => s.delete(id));
  await refresh();
}
