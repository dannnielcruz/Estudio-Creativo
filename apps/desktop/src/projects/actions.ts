import { cleanTags, foldText, newestInfo, type ProjectInfo } from "@estudio/document";
import { useApp } from "../store";
import { deleteProject, getRecents, loadProject, saveProject, setRecents, type RecentItem } from "../storage";
import { getEntry, listCatalog, noteProject, putEntry, worthKeeping, type CatalogEntry } from "./catalog";

/** Todos los proyectos de este equipo: el catálogo más los recientes de antes de que existiera. */
export async function listProjects(): Promise<CatalogEntry[]> {
  const known = await listCatalog().catch(() => [] as CatalogEntry[]);
  const ids = new Set(known.map((e) => e.id));
  const recents = new Map(getRecents().map((r: RecentItem) => [r.id, r]));
  // La miniatura más reciente vive en Recientes: el guardado automático solo la actualiza ahí.
  const current: CatalogEntry[] = known.map((e) => ({ ...e, thumb: recents.get(e.id)?.thumb ?? e.thumb }));
  const old: CatalogEntry[] = [...recents.values()].filter((r) => !ids.has(r.id)).map((r) => ({ ...r }));
  return [...current, ...old].sort((a, b) => b.updatedAt - a.updatedAt);
}

export interface ProjectQuery { text: string; client: string; folder: string; tag: string }
export const NO_CLIENT = "\u0000sin";

export function filterProjects(all: CatalogEntry[], q: ProjectQuery): CatalogEntry[] {
  const words = foldText(q.text).split(/\s+/).filter(Boolean);
  return all.filter((e) => {
    const i = e.info;
    if (q.client && (q.client === NO_CLIENT ? !!i?.client : foldText(i?.client ?? "") !== foldText(q.client))) return false;
    if (q.folder && foldText(i?.folder ?? "") !== foldText(q.folder)) return false;
    if (q.tag && !i?.tags?.some((t) => foldText(t) === foldText(q.tag))) return false;
    const hay = foldText([e.name, i?.client, i?.folder, ...(i?.tags ?? [])].filter(Boolean).join(" "));
    return words.every((w) => hay.includes(w));
  });
}

/** Valores ya usados, sin repetir por mayúsculas o acentos, en orden alfabético. */
export function distinct(values: (string | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) if (v && !seen.has(foldText(v))) seen.set(foldText(v), v);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Cambia cliente, carpeta y etiquetas. No mueve ni renombra ningún archivo: en el proyecto abierto queda dentro
 * (viaja al guardar) y en los demás, en la copia de este equipo.
 */
export async function setProjectInfo(id: string, input: { client: string; folder: string; tags: string[] }): Promise<void> {
  const client = input.client.trim(), folder = input.folder.trim(), tags = cleanTags(input.tags);
  const info: ProjectInfo = { ...(client ? { client } : {}), ...(folder ? { folder } : {}), ...(tags.length ? { tags } : {}), at: Date.now() };
  const app = useApp.getState();
  if (app.doc?.id === id && !app.readOnly) {
    app.annotate((d) => ({ ...d, info }));
    await noteProject(useApp.getState().doc!);
    return;
  }
  const entry = (await getEntry(id)) ?? (await listProjects()).find((e) => e.id === id);
  if (entry) await putEntry({ ...entry, info });
  // También en la copia guardada en el equipo, para que al abrirla y guardar viaje con el archivo.
  const doc = await loadProject(id).catch(() => null);
  if (doc) await saveProject({ ...doc, info });
}

/** La organización vigente de un proyecto. */
export async function projectInfo(id: string): Promise<{ name: string; info?: ProjectInfo } | null> {
  const app = useApp.getState();
  const entry = await getEntry(id).catch(() => undefined);
  if (app.doc?.id === id) return { name: app.doc.name, info: newestInfo(entry?.info, app.doc.info) };
  const e = entry ?? (await listProjects()).find((x) => x.id === id);
  return e ? { name: e.name, info: e.info } : null;
}

/** Quitar de Recientes: si está organizado o comentado, sigue en Proyectos; si no, se borra del equipo como antes. */
export async function dropRecent(id: string): Promise<boolean> {
  const entry = await getEntry(id).catch(() => undefined);
  if (!worthKeeping(entry)) { await deleteProject(id); return false; }
  const thumb = getRecents().find((r) => r.id === id)?.thumb;
  if (entry && thumb) await putEntry({ ...entry, thumb });
  setRecents(getRecents().filter((r) => r.id !== id));
  return true;
}
