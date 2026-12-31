import { storedFont } from "./projectFonts";
import { setFont } from "./canvasFont";
import {
  addAsset, addNode, addScreen, createUiData, deviceForSize, duplicateNode, enableAutoLayout, disableAutoLayout, groupInFrame, layoutRoot, makeComponent,
  moveNode, newAsset, newUiNode, parseRid, patchByRid, removeNode, renderFrameSvg, reorderNode, ungroup, buildDemoUi, createMeasurer, screenToHtml, siteFiles, reactProject, zipFiles, fontsUsed, canEmbed,
  type LNode, type Measurer, type StudioDocument, type TextSpec, type UiData, type UiNode, type UiNodeType,
} from "@estudio/document";
import { useApp } from "./store";
import { useUi } from "./uiStore";
import { loadImage } from "./render";
import { readFileAsDataURL, saveFile } from "./platform";
import { encodeCanvas } from "./encodeImage";
import { otFamily } from "./otFonts";

// ---------- Texto real del navegador ----------

let ctx: CanvasRenderingContext2D | null = null;
const widthFn = (s: string, n: TextSpec) => {
  ctx ??= document.createElement("canvas").getContext("2d")!;
  setFont(ctx, `${n.italic ? "italic " : ""}${n.fontWeight} ${n.fontSize}px ${otFamily(n.fontFamily, n.features ?? "", n.fontWeight >= 600, !!n.italic)}`);
  ctx.fontKerning = n.kerning === false ? "none" : "auto";
  return ctx.measureText(s).width + s.length * n.letterSpacing;
};
export const measurer: Measurer = createMeasurer(widthFn);

// ---------- Acceso al diseño ----------

export const getUi = (): UiData | undefined => useApp.getState().doc?.ui;
const withUi = (fn: (ui: UiData) => UiData) => (d: StudioDocument): StudioDocument => (d.ui ? { ...d, ui: fn(d.ui) } : d);

export function commitUi(label: string, fn: (ui: UiData) => UiData) { useApp.getState().commit(label, withUi(fn)); }
export function previewUi(fn: (ui: UiData) => UiData) { useApp.getState().preview(withUi(fn)); }
export function endPreviewUi(label: string) { useApp.getState().endPreview(label); }

/** Crea el diseño UI del documento si todavía no existe (una pantalla del tamaño del proyecto). */
export function ensureUi(): void {
  const st = useApp.getState(); const d = st.doc; if (!d || d.ui) return;
  st.commit("Iniciar diseño UI", (doc) => {
    let ui = createUiData(); const dev = deviceForSize(doc.width, doc.height);
    ui = addScreen(ui, ui.pages[0].id, { deviceId: dev?.id, w: doc.width, h: doc.height, name: dev?.name ?? doc.name, x: 0, y: 0 }).ui;
    return { ...doc, ui };
  });
}

export function loadDemo() { commitUi("Cargar ejemplo", () => buildDemoUi()); useUi.getState().setPage(getUi()?.pages[0].id ?? null); useUi.getState().setSel([]); }

// ---------- Layout del lienzo ----------

const layoutCache = new WeakMap<UiData, Map<string, LNode[]>>();
export function layoutPage(ui: UiData, pageId: string): LNode[] {
  let m = layoutCache.get(ui); if (!m) layoutCache.set(ui, (m = new Map()));
  const hit = m.get(pageId); if (hit) return hit;
  const page = ui.pages.find((p) => p.id === pageId) ?? ui.pages[0];
  const out = page.roots.map((r) => layoutRoot(ui, r, measurer)).filter((l): l is LNode => !!l);
  m.set(pageId, out); return out;
}
export function assetMap(doc: StudioDocument) { return doc.assets; }

// ---------- Acciones ----------

/** Id real (sin instancia) al que se aplican acciones estructurales. */
const realIds = (ui: UiData | null | undefined, ids: string[]) => (ui ? ids.filter((i) => ui.nodes[i]) : []);

export function patchSelection(patch: Partial<UiNode>, label = "Editar") {
  const ids = useUi.getState().sel;
  commitUi(label, (ui) => ids.reduce((u, id) => patchByRid(u, id, patch), ui));
}
export function patchLive(patch: Partial<UiNode>) { const ids = useUi.getState().sel; previewUi((ui) => ids.reduce((u, id) => patchByRid(u, id, patch), ui)); }

export function deleteSelection() {
  const ids = realIds(getUi()!, useUi.getState().sel); if (!ids.length) return;
  commitUi("Eliminar", (ui) => ids.reduce((u, id) => removeNode(u, id), ui)); useUi.getState().setSel([]);
}
export function duplicateSelection(offset = 24) {
  const ids = realIds(getUi()!, useUi.getState().sel); if (!ids.length) return;
  const out: string[] = [];
  commitUi("Duplicar", (ui) => ids.reduce((u, id) => { const r = duplicateNode(u, id, { x: offset, y: offset }); if (r.id) out.push(r.id); return r.ui; }, ui));
  useUi.getState().setSel(out);
}
export function groupSelection() {
  const ids = realIds(getUi()!, useUi.getState().sel); if (!ids.length) return;
  let made: string | null = null;
  commitUi("Agrupar", (ui) => { const g = groupInFrame(ui, ids); if (g) made = g.id; return g ? g.ui : ui; });
  if (made) useUi.getState().setSel([made]);
}
export function ungroupSelection() {
  const ids = realIds(getUi()!, useUi.getState().sel); let out: string[] = [];
  commitUi("Desagrupar", (ui) => ids.reduce((u, id) => { if (u.nodes[id]?.type !== "frame" || u.nodes[id].componentId) return u; const r = ungroup(u, id); out = [...out, ...r.ids]; return r.ui; }, ui));
  if (out.length) useUi.getState().setSel(out);
}
export function toggleAutoLayout() {
  const id = useUi.getState().sel[0]; const n = getUi()?.nodes[id ?? ""]; if (!n || n.type !== "frame") return;
  commitUi(n.layout ? "Quitar auto layout" : "Auto layout", (ui) => (n.layout ? disableAutoLayout(ui, id, measurer) : enableAutoLayout(ui, id)));
}
export function reorder(how: "front" | "back" | "forward" | "backward") {
  const ids = realIds(getUi()!, useUi.getState().sel); commitUi("Reordenar", (ui) => ids.reduce((u, id) => reorderNode(u, id, how), ui));
}
/** Arrastrar una fila del árbol de capas sobre otra del mismo nivel: la reordena, o la duplica con Ctrl/⌘ o Alt. */
export function dropNode(dragId: string, targetId: string, copy: boolean): boolean {
  const ui = getUi(); const d = ui?.nodes[dragId], t = ui?.nodes[targetId];
  if (!ui || !d || !t || dragId === targetId) return false;
  if ((d.parentId ?? null) !== (t.parentId ?? null)) { useApp.getState().toast("Suéltala sobre un elemento de su mismo nivel.", "info"); return false; }
  let made: string | null = null;
  commitUi(copy ? "Duplicar" : "Reordenar", (u) => {
    let id = dragId;
    if (copy) { const r = duplicateNode(u, dragId, { x: 0, y: 0 }); if (!r.id) return u; id = r.id; made = r.id; u = r.ui; }
    const list = t.parentId ? u.nodes[t.parentId].children : (u.pages.find((pg) => pg.roots.includes(targetId))?.roots ?? []);
    return reorderNode(u, id, list.indexOf(targetId));
  });
  useUi.getState().setSel([made ?? dragId]);
  return true;
}
export function createComponentFromSelection() {
  const id = useUi.getState().sel[0]; if (!id || !getUi()?.nodes[id]) return;
  let made: string | null = null;
  commitUi("Crear componente", (ui) => { const r = makeComponent(ui, id); if (r) made = ui.nodes[id].type === "frame" ? id : r.ui.components[r.id].rootId; return r ? r.ui : ui; });
  if (made) useUi.getState().setSel([made]);
}

/** Crea un nodo nuevo dentro de `parentId` (o al nivel de la página). */
export function createNode(type: UiNodeType, parentId: string | null, patch: Partial<UiNode>): string {
  const n = newUiNode(type, patch);
  const pageId = useUi.getState().pageId ?? getUi()!.pages[0].id;
  commitUi(`Crear ${n.name.toLowerCase()}`, (ui) => addNode(ui, n, parentId, { pageId }));
  return n.id;
}
export function reparent(id: string, parentId: string | null, x: number, y: number) {
  commitUi("Mover a otro frame", (ui) => { const out = moveNode(ui, id, parentId); return out === ui ? ui : { ...out, nodes: { ...out.nodes, [id]: { ...out.nodes[id], x, y } } }; });
}

export async function importImageInto(file: File, parentId: string | null) {
  const src = await readFileAsDataURL(file); const img = await loadImage(src);
  const asset = newAsset(src, img.naturalWidth, img.naturalHeight, file.type || "image/png");
  const w = Math.min(320, img.naturalWidth), h = Math.round(w * img.naturalHeight / img.naturalWidth);
  const n = newUiNode("image", { name: file.name.replace(/\.[^.]+$/, ""), w, h, x: 40, y: 40, assetId: asset.id, fill: null });
  const pageId = useUi.getState().pageId ?? getUi()!.pages[0].id;
  useApp.getState().commit("Importar imagen", (d) => (d.ui ? { ...addAsset(d, asset), ui: addNode(d.ui, n, parentId, { pageId }) } : d));
  useUi.getState().setSel([n.id]);
}

export async function setImageFor(id: string, file: File) {
  const src = await readFileAsDataURL(file); const img = await loadImage(src);
  const asset = newAsset(src, img.naturalWidth, img.naturalHeight, file.type || "image/png");
  useApp.getState().commit("Cambiar imagen", (d) => (d.ui ? { ...addAsset(d, asset), ui: patchByRid(d.ui, id, { assetId: asset.id }) } : d));
}

// ---------- Exportar ----------

export const topFrameOf = (ui: UiData, rid: string | undefined): string | null => {
  if (!rid) return null;
  const real = parseRid(ui, rid); let id = real?.kind === "child" ? real.instId : rid;
  while (ui.nodes[id]?.parentId) id = ui.nodes[id].parentId!;
  return ui.nodes[id] ? id : null;
};

function svgToBlob(svg: string, w: number, h: number, format: "png" | "jpg" | "webp" | "avif", background: string | null, quality = 92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!;
      if (background) { g.fillStyle = background; g.fillRect(0, 0, w, h); }
      g.drawImage(img, 0, 0, w, h);
      encodeCanvas(c, format, quality).then(resolve, reject);
    };
    img.onerror = () => reject(new Error("No se pudo dibujar el diseño"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

export async function exportFrame(frameId: string, format: "png" | "jpg" | "webp" | "avif" | "svg", scale = 1, quality = 92): Promise<boolean> {
  const st = useApp.getState(); const doc = st.doc; if (!doc?.ui) return false;
  const r = renderFrameSvg(doc.ui, frameId, { assets: doc.assets, measurer, scale, background: format === "jpg" ? "#ffffff" : null }); if (!r) return false;
  const name = (doc.ui.nodes[frameId]?.name || "frame").replace(/[\\/:*?"<>|]+/g, "-") + (scale !== 1 ? `@${scale}x` : "");
  try {
    const blob = format === "svg" ? new Blob([r.svg], { type: "image/svg+xml" })
      : await svgToBlob(r.svg, Math.round(r.width * scale), Math.round(r.height * scale), format, format === "jpg" ? "#ffffff" : null, quality);
    const ok = await saveFile({ blob, defaultName: `${name}.${format}`, filterName: format.toUpperCase(), extensions: [format] });
    if (ok) st.toast(`Exportado ${name}.${format}`);
    return ok;
  } catch { st.toast("No se pudo exportar el frame.", "error"); return false; }
}

export async function exportSelectedFrame(format: "png" | "jpg" | "webp" | "avif" | "svg", o: { scale?: number; quality?: number } = {}) {
  const ui = getUi(); if (!ui) return;
  const id = topFrameOf(ui, useUi.getState().sel[0]) ?? ui.pages.find((p) => p.id === useUi.getState().pageId)?.roots[0] ?? ui.pages[0].roots[0];
  if (!id) { useApp.getState().toast("Primero crea una pantalla para exportar.", "error"); return; }
  await exportFrame(id, format, o.scale ?? 1, o.quality ?? 92);
}

/** Exporta la pantalla (con sus versiones responsivas) como una página HTML, o todo el diseño como sitio estático en .zip. */
export async function exportHtml(frameId: string | null, scope: "pantalla" | "sitio") {
  const st = useApp.getState(); const doc = st.doc; if (!doc?.ui) return;
  const asset = (id: string) => doc.assets[id]?.src;
  try {
    if (scope === "pantalla" && frameId) {
      const root = doc.ui.nodes[frameId]?.responsive?.of ?? frameId;
      const html = screenToHtml(doc.ui, root, { measurer, asset }); if (!html) return;
      const name = (doc.ui.nodes[root].name || "pagina").replace(/[\\/:*?"<>|]+/g, "-");
      if (await saveFile({ blob: new Blob([html], { type: "text/html" }), defaultName: `${name}.html`, filterName: "HTML", extensions: ["html"] })) st.toast(`Página exportada: ${name}.html`);
      return;
    }
    const files = siteFiles(doc.ui, { measurer, asset }); if (!files.length) { st.toast("No hay pantallas para exportar.", "error"); return; }
    const blob = new Blob([zipFiles(files) as BlobPart], { type: "application/zip" });
    if (await saveFile({ blob, defaultName: `${doc.name || "sitio"}-web.zip`, filterName: "ZIP", extensions: ["zip"] })) st.toast(`Sitio exportado: ${files.length} ${files.length === 1 ? "página" : "páginas"}.`);
  } catch { st.toast("No se pudo exportar el HTML.", "error"); }
}

/** Los archivos del proyecto de React de todo el diseño (lo usan Exportar y los agentes). */
export async function reactPackage(doc: StudioDocument) {
  const stored = await reactFonts(doc.ui!);
  return reactProject(doc.ui!, { measurer, asset: (id) => doc.assets[id]?.src, name: doc.name, font: (family) => stored.get(family) });
}

/** Exporta todo el diseño como un proyecto de React (Vite + TypeScript) en .zip. */
export async function exportReact() {
  const st = useApp.getState(); const doc = st.doc; if (!doc?.ui) return;
  try {
    const out = await reactPackage(doc);
    if (!out.screens.length) { st.toast("No hay pantallas para exportar.", "error"); return; }
    const blob = new Blob([zipFiles(out.files) as BlobPart], { type: "application/zip" });
    if (!(await saveFile({ blob, defaultName: `${doc.name || "diseno"}-react.zip`, filterName: "ZIP", extensions: ["zip"] }))) return;
    const n = out.warnings.length;
    st.toast(`Proyecto de React exportado: ${out.screens.length} ${out.screens.length === 1 ? "pantalla" : "pantallas"}.${n ? ` ${n} ${n === 1 ? "aviso" : "avisos"} en README.md.` : ""}`);
  } catch (e) { console.warn(e); st.toast("No se pudo exportar el proyecto de React.", "error"); }
}

/** Tipografías guardadas en este equipo que se pueden incluir en el proyecto exportado. */
async function reactFonts(ui: UiData) {
  const out = new Map<string, { bytes: Uint8Array; bold: boolean; italic: boolean }[]>();
  for (const use of fontsUsed(ui)) {
    const f = await storedFont(use);
    if (f && canEmbed(f.bytes)) out.set(use.family, [...(out.get(use.family) ?? []), { bytes: f.bytes, bold: f.bold, italic: f.italic }]);
  }
  return out;
}
