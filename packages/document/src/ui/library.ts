import { uid } from "../ids";
import type { Asset } from "../types";
import { descendantsOf } from "./model";
import type { ColorStyle, ComponentProp, EffectStyle, TextStyle, UiComponent, UiComponentSet, UiData, UiNode, UiPage } from "./types";

/** Bibliotecas compartidas (U2, ADR 0052): se publican los componentes y estilos del proyecto en un archivo `.estudio-lib` y se importan en otros proyectos; al volver a importar la misma biblioteca, los componentes se actualizan. */

export const LIBRARY_KIND = "estudio-library";
export const LIBRARY_VERSION = 1;
const MAX_NODES = 20000;

export interface LibraryComponent { id: string; name: string; setId?: string; variant?: Record<string, string>; props?: ComponentProp[]; nodes: UiNode[] }
export interface UiLibrary {
  kind: typeof LIBRARY_KIND; version: number; id: string; name: string; publishedAt: number;
  components: LibraryComponent[]; sets: UiComponentSet[];
  styles: { colors: ColorStyle[]; texts: TextStyle[]; effects: EffectStyle[] };
  assets: Record<string, Asset>;
}

/** Identidad de biblioteca de este proyecto (se crea la primera vez que se publica). */
export const ensureLibraryId = (ui: UiData): UiData => (ui.libraryId ? ui : { ...ui, libraryId: uid("lib") });

/** Componentes que esta biblioteca puede publicar: solo los propios (los importados de otra biblioteca no se republican). */
export const ownComponents = (ui: UiData): UiComponent[] => Object.values(ui.components).filter((c) => !c.source && ui.nodes[c.rootId]);

export function buildLibrary(ui: UiData, assets: Record<string, Asset>, name: string): UiLibrary | null {
  const comps = ownComponents(ui); if (!comps.length && !Object.keys(ui.styles.colors).length) return null;
  const used = new Set<string>();
  const components: LibraryComponent[] = comps.map((c) => {
    const nodes = [ui.nodes[c.rootId], ...descendantsOf(ui, c.rootId)].map((n) => ({ ...n, interactions: [], flowStart: false }));
    for (const n of nodes) if (n.assetId) used.add(n.assetId);
    return { id: c.id, name: c.name, ...(c.setId ? { setId: c.setId } : {}), ...(c.variant ? { variant: c.variant } : {}), ...(c.props ? { props: c.props } : {}), nodes };
  });
  const setIds = new Set(comps.map((c) => c.setId).filter((x): x is string => !!x));
  const libAssets: Record<string, Asset> = {}; for (const id of used) if (assets[id]) libAssets[id] = assets[id];
  const owned = new Set(comps.map((c) => c.id));
  return {
    kind: LIBRARY_KIND, version: LIBRARY_VERSION, id: ui.libraryId ?? uid("lib"), name: name || "Biblioteca", publishedAt: Date.now(),
    components: components.filter((c) => owned.has(c.id)), sets: [...setIds].map((s) => ui.componentSets[s]).filter(Boolean),
    styles: { colors: Object.values(ui.styles.colors).filter((c) => !c.source), texts: Object.values(ui.styles.texts), effects: Object.values(ui.styles.effects) },
    assets: libAssets,
  };
}

/** Valida un archivo de biblioteca (viene de fuera). Devuelve null si no sirve. */
export function parseLibrary(raw: unknown): UiLibrary | null {
  const r = raw as Partial<UiLibrary> | null;
  if (!r || typeof r !== "object" || r.kind !== LIBRARY_KIND || typeof r.id !== "string" || !Array.isArray(r.components)) return null;
  if (typeof r.version === "number" && r.version > LIBRARY_VERSION) return null;
  let count = 0;
  const components: LibraryComponent[] = [];
  for (const c of r.components.slice(0, 500)) {
    if (!c || typeof c.id !== "string" || !Array.isArray(c.nodes) || !c.nodes.length) continue;
    const nodes = c.nodes.filter((n) => n && typeof n.id === "string" && typeof n.type === "string");
    count += nodes.length; if (count > MAX_NODES || !nodes.length) return null;
    components.push({ id: c.id, name: typeof c.name === "string" ? c.name.slice(0, 100) : "Componente", setId: typeof c.setId === "string" ? c.setId : undefined, variant: c.variant, props: Array.isArray(c.props) ? c.props : undefined, nodes });
  }
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v.slice(0, 2000) as T[]) : []);
  return {
    kind: LIBRARY_KIND, version: LIBRARY_VERSION, id: r.id.slice(0, 100), name: typeof r.name === "string" ? r.name.slice(0, 100) : "Biblioteca", publishedAt: typeof r.publishedAt === "number" ? r.publishedAt : 0,
    components, sets: list<UiComponentSet>(r.sets).filter((s) => s && typeof s.id === "string"),
    styles: { colors: list<ColorStyle>(r.styles?.colors).filter((s) => s && typeof s.id === "string"), texts: list<TextStyle>(r.styles?.texts).filter((s) => s && typeof s.id === "string"), effects: list<EffectStyle>(r.styles?.effects).filter((s) => s && typeof s.id === "string") },
    assets: r.assets && typeof r.assets === "object" ? (r.assets as Record<string, Asset>) : {},
  };
}

export interface LibraryImport { ui: UiData; assets: Record<string, Asset>; added: number; updated: number; styles: number }

/** Trae una biblioteca: agrega los componentes nuevos, actualiza los que ya venían de ella y reutiliza estilos con el mismo nombre. */
export function importLibrary(ui: UiData, lib: UiLibrary): LibraryImport {
  let out: UiData = ui; const nodes = { ...ui.nodes };
  // estilos: se reutiliza el del mismo nombre
  const styleMap: Record<string, string> = {}; let styleCount = 0;
  const mergeStyles = <S extends { id: string; name: string }>(kind: "colors" | "texts" | "effects", list: S[]) => {
    const cur = { ...(out.styles[kind] as unknown as Record<string, S>) };
    for (const s of list) {
      const same = Object.values(cur).find((x) => x.name === s.name);
      if (same) { styleMap[s.id] = same.id; continue; }
      const id = uid(kind === "colors" ? "color" : kind === "texts" ? "text" : "fx");
      const modes = (s as unknown as ColorStyle).modes;
      const keepModes = modes ? Object.fromEntries(Object.entries(modes).filter(([m]) => out.styles.modes.some((x) => x.id === m))) : undefined;
      cur[id] = { ...s, id, ...(keepModes && Object.keys(keepModes).length ? { modes: keepModes } : { modes: undefined }) } as S; styleMap[s.id] = id; styleCount++;
    }
    out = { ...out, styles: { ...out.styles, [kind]: cur } };
  };
  mergeStyles("colors", lib.styles.colors); mergeStyles("texts", lib.styles.texts); mergeStyles("effects", lib.styles.effects);

  // ids de componentes y de nodos
  const compMap: Record<string, string> = {}; const existing: Record<string, UiComponent> = {};
  for (const c of lib.components) {
    const local = Object.values(ui.components).find((x) => x.source?.lib === lib.id && x.source.key === c.id);
    if (local && ui.nodes[local.rootId]) { compMap[c.id] = local.id; existing[c.id] = local; } else compMap[c.id] = uid("comp");
  }
  const nodeMap: Record<string, string> = {};
  for (const c of lib.components) for (const n of c.nodes) nodeMap[n.id] = uid("n");
  for (const c of lib.components) { const ex = existing[c.id]; if (ex) nodeMap[c.nodes[0].id] = ex.rootId; }

  // sets de variantes
  const setMap: Record<string, string> = {}; const sets = { ...out.componentSets };
  for (const s of lib.sets) {
    const used = lib.components.some((c) => c.setId === s.id);
    if (!used) continue;
    const localComp = Object.values(ui.components).find((x) => x.source?.lib === lib.id && lib.components.some((c) => c.setId === s.id && c.id === x.source!.key));
    const id = localComp?.setId ?? uid("set"); setMap[s.id] = id; sets[id] = { ...s, id };
  }

  // página de la biblioteca
  const pageName = `Biblioteca · ${lib.name}`;
  let page: UiPage | undefined = out.pages.find((p) => p.name === pageName); let pages = out.pages;
  if (!page) { page = { id: uid("page"), name: pageName, roots: [] }; pages = [...pages, page]; }
  let x = Math.max(0, ...page.roots.map((r) => (nodes[r] ? nodes[r].x + nodes[r].w + 80 : 0)));
  const roots = [...page.roots]; const components = { ...out.components };
  let added = 0, updated = 0;
  const remapPath = (key: string) => key.split("/").map((p) => nodeMap[p] ?? p).join("/");
  for (const c of lib.components) {
    const ex = existing[c.id]; const rootNew = nodeMap[c.nodes[0].id];
    if (ex) { // se quitan los descendientes viejos; el frame principal conserva su id y su sitio
      const old = nodes[ex.rootId]; for (const d of descendantsOf({ ...out, nodes }, ex.rootId)) delete nodes[d.id];
      void old;
    }
    for (const n of c.nodes) {
      const id = nodeMap[n.id]; const isRoot = n.id === c.nodes[0].id; const keep = isRoot && ex ? nodes[ex.rootId] : undefined;
      const styles: UiNode["styles"] = {}; for (const [k, v] of Object.entries(n.styles ?? {})) if (typeof v === "string" && styleMap[v]) (styles as Record<string, string>)[k] = styleMap[v];
      const next: UiNode = {
        ...n, id, parentId: isRoot ? null : nodeMap[n.parentId ?? ""] ?? null, children: (n.children ?? []).map((k) => nodeMap[k]).filter(Boolean), styles,
        interactions: [], flowStart: false,
        componentId: isRoot ? compMap[c.id] : n.componentId ? compMap[n.componentId] : undefined,
        instanceOf: n.instanceOf ? compMap[n.instanceOf] ?? n.instanceOf : undefined,
        overrides: Object.fromEntries(Object.entries(n.overrides ?? {}).map(([k, v]) => [remapPath(k), v])),
        propValues: n.propValues,
        ...(isRoot ? { x: keep?.x ?? x, y: keep?.y ?? 0 } : {}),
      };
      if (!next.componentId) delete next.componentId; if (!next.instanceOf) delete next.instanceOf;
      nodes[id] = next;
    }
    const props = c.props?.map((p) => ({ ...p, target: nodeMap[p.target] ?? p.target }));
    components[compMap[c.id]] = { id: compMap[c.id], name: c.name, rootId: rootNew, ...(c.setId && setMap[c.setId] ? { setId: setMap[c.setId] } : {}), ...(c.variant ? { variant: c.variant } : {}), ...(props ? { props } : {}), source: { lib: lib.id, key: c.id } };
    if (ex) updated++; else { added++; roots.push(rootNew); x += (c.nodes[0].w ?? 100) + 80; }
  }
  pages = pages.map((p) => (p.id === page!.id ? { ...p, roots } : p));
  out = { ...out, nodes, components, componentSets: sets, pages };
  return { ui: out, assets: lib.assets, added, updated, styles: styleCount };
}
