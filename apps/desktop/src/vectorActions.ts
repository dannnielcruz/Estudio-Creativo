import { cmykVector, rgbToCmykBytes } from "./cmykPdf";
import { fontForLayer, pdfTextLayout } from "./pdfFonts";
import { type TextLayer,
  alignLayers, blendLayers, boundsOf, booleanLayers, cutAtNodes, offsetSubpaths, outlineStroke, simplifySubpath, transformSubpaths, transformLayers, distributeLayers, exportSvg, expandGroups, groupLayers, parseSvg, parseEps, epsSource, encodeEps, placeImportedLayers,
  removeNodes, rotationAbout, scaleAbout, shapeToPath, ungroupLayers, unionBox, boxOfLayer, uid, encodePdfVector, pdfPages,
  type AlignMode, type BooleanOp, type Box, type DistributeMode, type Layer, type StudioDocument, type Subpath,
  OP_NAMES, artboardBounds, createSymbol, deleteSymbol, detachSymbolInstance, getSymbol, insertInstance, instanceLayers, instanceOf, redefineSymbol, renameSymbol,
} from "@estudio/document";
import { useApp } from "./store";
import { rasterText, createCanvas, ensureAssets, layerBounds, renderDocument , measureRun } from "./render";
import { deflate } from "./printOps";
import { useVector, type NodeRef } from "./vectorStore";
import { saveFile } from "./platform";

export const selectIds = (ids: string[]) => {
  useVector.getState().setSel([...ids]); // copia: volver a elegir lo mismo también cuenta (chrome/reveal.ts)
  useApp.setState({ activeLayerId: ids.at(-1) ?? null });
};

export const selectedLayers = (doc: StudioDocument | null, ids: string[]): Layer[] => (doc ? doc.layers.filter((l) => ids.includes(l.id)) : []);
export const selectionBox = (doc: StudioDocument | null, ids: string[]): Box | null => {
  const ls = selectedLayers(doc, ids);
  return ls.length ? unionBox(ls.map(boxOf)) : null;
};
/** Caja de una capa; el texto usa su medida real y, girado, la caja que envuelve su giro. */
export const boxOf = (l: Layer): Box => {
  if (l.kind !== "text") return boxOfLayer(l);
  const b = layerBounds(l);
  if (!l.rotation) return b;
  const r = (l.rotation * Math.PI) / 180, c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r));
  const w = b.width * c + b.height * n, h = b.width * n + b.height * c;
  return { x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - h / 2, width: w, height: h };
};

/** Como `transformLayers`, pero el texto gira, escala y se recoloca por su centro real. */
export function transformAll(doc: StudioDocument, ids: string[], m: [number, number, number, number, number, number]): StudioDocument {
  const out = transformLayers(doc, ids, m);
  const [a, b, c, d, e, f] = m;
  const sx = Math.hypot(a, b) || 1, flip = a * d - b * c < 0;
  const set = new Set(ids);
  return { ...out, layers: out.layers.map((l, i) => {
    const o = doc.layers[i];
    if (!set.has(o.id) || o.kind !== "text") return l;
    const nb = layerBounds(o);
    const cx = nb.x + nb.width / 2, cy = nb.y + nb.height / 2;
    const ncx = a * cx + c * cy + e, ncy = b * cx + d * cy + f;
    const fontSize = Math.max(1, o.fontSize * sx);
    const w = nb.width * sx, h = nb.height * sx;
    const ang = flip ? 0 : (Math.atan2(b, a) * 180) / Math.PI;
    const rot = ((o.rotation ?? 0) + ang) % 360;
    return { ...o, fontSize, letterSpacing: o.letterSpacing ? o.letterSpacing * sx : undefined, x: ncx - w / 2, y: ncy - h / 2, ...(rot ? { rotation: rot } : { rotation: undefined }) } as Layer;
  }) };
}

export function translateLayers(doc: StudioDocument, ids: string[], dx: number, dy: number): StudioDocument {
  const set = new Set(ids);
  return { ...doc, layers: doc.layers.map((l) => (set.has(l.id) ? ({ ...l, x: l.x + dx, y: l.y + dy } as Layer) : l)), updatedAt: Date.now() };
}

export function deleteSelection() {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  if (v.nodes.length) { deleteNodes(v.nodes); return; }
  if (!v.sel.length) return;
  const ids = new Set(v.sel);
  app.commit("Eliminar", (d) => ({ ...d, layers: d.layers.filter((l) => !ids.has(l.id)), updatedAt: Date.now() }));
  selectIds([]);
}

export function deleteNodes(refs: NodeRef[]) {
  const app = useApp.getState();
  if (!app.doc || !refs.length) return;
  app.commit("Eliminar nodos", (d) => {
    const layers: Layer[] = [];
    for (const l of d.layers) {
      const mine = refs.filter((r) => r.layerId === l.id);
      if (!mine.length || l.kind !== "path") { layers.push(l); continue; }
      const subs: Subpath[] = [];
      l.subpaths.forEach((sp, si) => {
        const idx = mine.filter((r) => r.sub === si).map((r) => r.idx);
        if (!idx.length) { subs.push(sp); return; }
        const next = removeNodes(sp, idx);
        if (next) subs.push(next);
      });
      if (subs.length) layers.push({ ...l, subpaths: subs });
    }
    return { ...d, layers, updatedAt: Date.now() };
  });
  useVector.getState().setNodes([]);
  const doc = useApp.getState().doc!;
  useVector.getState().setSel(useVector.getState().sel.filter((id) => doc.layers.some((l) => l.id === id)));
}

export function groupSelection() {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || v.sel.length < 2) return app.toast("Selecciona al menos dos objetos para agrupar.", "info");
  let ids: string[] = [];
  app.commit("Agrupar", (d) => {
    const r = groupLayers(d, v.sel);
    // las capas del grupo deben quedar contiguas para que el SVG las agrupe
    const inG = r.doc.layers.filter((l) => l.groupId === r.groupId), rest = r.doc.layers.filter((l) => l.groupId !== r.groupId);
    const topIdx = Math.max(...inG.map((l) => r.doc.layers.indexOf(l)));
    const before = r.doc.layers.slice(0, topIdx + 1).filter((l) => l.groupId !== r.groupId).length;
    ids = inG.map((l) => l.id);
    return { ...r.doc, layers: [...rest.slice(0, before), ...inG, ...rest.slice(before)] };
  });
  selectIds(ids);
}

export function ungroupSelection() {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  if (!selectedLayers(app.doc, v.sel).some((l) => l.groupId)) return app.toast("La selección no está agrupada.", "info");
  app.commit("Desagrupar", (d) => ungroupLayers(d, v.sel));
}

export function booleanOp(op: BooleanOp) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  // convierte rectángulos/elipses de Foto en trazados para poder combinarlos
  const prep = (d: StudioDocument) => v.sel.reduce((acc, id) => shapeToPath(acc, id), d);
  const paths = prep(app.doc).layers.filter((l) => l.kind === "path" && v.sel.includes(l.id));
  if (paths.length < 2) return app.toast("Selecciona al menos dos formas o trazados.", "info");
  let created: string | null = null;
  app.commit(`Combinar: ${OP_NAMES[op]}`, (d) => { const r = booleanLayers(prep(d), v.sel, op); created = r.layer?.id ?? null; return r.doc; });
  if (created) selectIds([created]); else { selectIds([]); app.toast("El resultado quedó vacío (las formas no se tocan).", "info"); }
}

/** El objeto clave en vigor, cuando se alinea o reparte respecto a uno. */
export function keyObject(): string | null {
  const v = useVector.getState();
  if (v.alignTo !== "key" || v.sel.length < 2) return null;
  return v.keyId && v.sel.includes(v.keyId) ? v.keyId : v.sel[v.sel.length - 1];
}

export function alignSelection(mode: AlignMode) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.sel.length) return;
  const ab = app.doc.artboards.find((a) => a.id === v.artboardId) ?? app.doc.artboards[0];
  const key = keyObject();
  if (key) {
    // Se mueve todo menos el objeto clave (y su grupo).
    app.commit("Alinear", (d) => {
      const layer = d.layers.find((l) => l.id === key)!;
      const held = new Set(expandGroups(d, [key]));
      return alignLayers(d, expandGroups(d, v.sel).filter((id) => !held.has(id)), mode, boxOfLayer(layer));
    });
    return;
  }
  const to = v.alignTo === "artboard" ? ab : undefined;
  if (!to && v.sel.length < 2) return app.toast("Elige 2 objetos o cambia a “Alinear a la mesa”.", "info");
  app.commit("Alinear", (d) => alignLayers(d, expandGroups(d, v.sel), mode, to));
}
export function distributeSelection(mode: DistributeMode) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  if (v.sel.length < 3) return app.toast("Distribuir necesita al menos 3 objetos.", "info");
  app.commit("Distribuir", (d) => distributeLayers(d, v.sel, mode));
}

/** Deja exactamente `gap` px entre los objetos elegidos; el objeto clave no se mueve. */
export function spaceSelection(mode: DistributeMode, gap: number) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  if (v.sel.length < 2) return app.toast("Elige al menos 2 objetos.", "info");
  const anchor = keyObject();
  app.commit("Repartir con espacio fijo", (d) => distributeLayers(d, v.sel, mode, { gap, anchor }));
}

/** Mezcla de formas: `steps` pasos intermedios entre los dos objetos elegidos. */
export function blendSelection(steps: number) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return;
  if (v.sel.length !== 2) return app.toast("Elige exactamente 2 formas o trazados para mezclar.", "info");
  let made: string[] = [];
  app.commit("Mezclar formas", (d) => { const r = blendLayers(d, v.sel[0], v.sel[1], steps); made = r.ids; return r.doc; });
  if (made.length) selectIds([v.sel[0], ...made, v.sel[1]]);
  else app.toast("Solo se pueden mezclar formas y trazados.", "info");
}

export function rotateSelection(deg: number) {
  const app = useApp.getState(), v = useVector.getState();
  const box = selectionBox(app.doc, v.sel);
  if (!box) return;
  app.commit("Girar", (d) => transformAll(d, v.sel, rotationAbout(deg, box.x + box.width / 2, box.y + box.height / 2)));
}
export function flipSelection(axis: "h" | "v") {
  const app = useApp.getState(), v = useVector.getState();
  const box = selectionBox(app.doc, v.sel);
  if (!box) return;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  app.commit(axis === "h" ? "Voltear horizontal" : "Voltear vertical", (d) => transformAll(d, v.sel, axis === "h" ? scaleAbout(-1, 1, cx, cy) : scaleAbout(1, -1, cx, cy)));
}
export function resizeSelection(w: number | null, h: number | null) {
  const app = useApp.getState(), v = useVector.getState();
  const box = selectionBox(app.doc, v.sel);
  if (!box || box.width < 0.01 || box.height < 0.01) return;
  const sx = w && w > 0 ? w / box.width : 1, sy = h && h > 0 ? h / box.height : 1;
  app.commit("Cambiar tamaño", (d) => transformAll(d, v.sel, scaleAbout(sx, sy, box.x, box.y)));
}
export function moveSelectionTo(x: number | null, y: number | null) {
  const app = useApp.getState(), v = useVector.getState();
  const box = selectionBox(app.doc, v.sel);
  if (!box) return;
  app.commit("Mover", (d) => translateLayers(d, v.sel, x === null ? 0 : x - box.x, y === null ? 0 : y - box.y));
}

export function duplicateSelection(offset = 16) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.sel.length) return;
  const ids: string[] = [];
  const gmap = new Map<string, string>();
  app.commit("Duplicar", (d) => {
    const layers = [...d.layers];
    for (const id of v.sel) {
      const i = layers.findIndex((l) => l.id === id); if (i < 0) continue;
      const src = layers[i];
      const g = src.groupId ? (gmap.get(src.groupId) ?? (gmap.set(src.groupId, uid("group")), gmap.get(src.groupId)!)) : null;
      const copy = { ...src, id: uid("layer"), x: src.x + offset, y: src.y + offset, name: `${src.name} copia`, groupId: g } as Layer;
      ids.push(copy.id); layers.push(copy);
    }
    return { ...d, layers, updatedAt: Date.now() };
  });
  selectIds(ids);
}

export function nudge(dx: number, dy: number) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.sel.length) return;
  app.commit("Mover", (d) => translateLayers(d, v.sel, dx, dy));
}

export function reorderSelection(dir: 1 | -1 | "top" | "bottom") {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.sel.length) return;
  app.commit("Ordenar", (d) => {
    const picked = d.layers.filter((l) => v.sel.includes(l.id)), rest = d.layers.filter((l) => !v.sel.includes(l.id));
    if (dir === "top") return { ...d, layers: [...rest, ...picked] };
    if (dir === "bottom") return { ...d, layers: [...picked, ...rest] };
    const layers = d.layers.slice();
    const order = dir === 1 ? [...layers.keys()].reverse() : [...layers.keys()];
    for (const i of order) {
      const j = i + dir;
      if (v.sel.includes(layers[i].id) && j >= 0 && j < layers.length && !v.sel.includes(layers[j].id)) [layers[i], layers[j]] = [layers[j], layers[i]];
    }
    return { ...d, layers };
  });
}

/** Arrastrar una capa del panel sobre otra: la lleva a esa posición, o la duplica allí con Ctrl/⌘ o Alt. */
export function dropLayer(dragId: string, targetId: string, copy: boolean) {
  const app = useApp.getState(); if (!app.doc || dragId === targetId) return;
  let made: string | null = null;
  app.commit(copy ? "Duplicar" : "Reordenar", (d) => {
    const layers = d.layers.slice(); const from = layers.findIndex((l) => l.id === dragId); if (from < 0) return d;
    let item = layers[from];
    if (copy) { item = { ...item, id: uid("layer"), name: `${item.name} copia`, groupId: null } as Layer; made = item.id; } else layers.splice(from, 1);
    const to = layers.findIndex((l) => l.id === targetId); if (to < 0) return d;
    layers.splice(to, 0, item);
    return { ...d, layers, updatedAt: Date.now() };
  });
  selectIds([made ?? dragId]);
}

// ---------- EPS ----------

export async function importEpsFile(file: File, o: { asNew?: boolean } = {}) {
  const app = useApp.getState();
  try {
    const imp = parseEps(epsSource(new Uint8Array(await file.arrayBuffer())));
    if (!imp.layers.length) return app.toast("El EPS no tiene formas que se puedan editar.", "error");
    if (!app.doc || o.asNew) app.newProject({ name: file.name.replace(/\.[^.]+$/, ""), width: Math.max(16, imp.width), height: Math.max(16, imp.height), background: null }, "vector");
    const st = useApp.getState();
    const ab = st.doc!.artboards.find((a) => a.id === useVector.getState().artboardId) ?? st.doc!.artboards[0];
    const layers = imp.layers.map((l) => ({ ...l, x: l.x + (ab?.x ?? 0), y: l.y + (ab?.y ?? 0) }));
    st.commit("Importar EPS", (d) => ({ ...d, layers: [...d.layers, ...layers], updatedAt: Date.now() }));
    selectIds(layers.map((l) => l.id));
    app.toast(`EPS importado: ${layers.length} objeto${layers.length === 1 ? "" : "s"}` + (imp.skipped.length ? ` (aviso: ${imp.skipped.join(", ")})` : ""));
  } catch (e) { app.toast((e as Error).message || "No se pudo importar el EPS.", "error"); }
}

export async function exportEpsFile(artboardId?: string) {
  const app = useApp.getState();
  if (!app.doc) return;
  try {
    const { text, notes } = encodeEps(app.doc, artboardId);
    if (await saveFile({ blob: new Blob([text], { type: "application/postscript" }), defaultName: `${app.doc.name}.eps`, filterName: "EPS", extensions: ["eps"] }))
      app.toast("Exportado como EPS" + (notes.length ? ` (aviso: ${notes.join("; ")})` : ""));
  } catch { app.toast("No se pudo exportar el EPS.", "error"); }
}

// ---------- SVG ----------

export async function importSvgFile(file: File, o: { asNew?: boolean } = {}) {
  const app = useApp.getState();
  try {
    const text = await file.text();
    const imp = parseSvg(text);
    if (!imp.layers.length) return app.toast("El SVG no tiene formas que se puedan editar.", "error");
    if (!app.doc || o.asNew) {
      app.newProject({ name: file.name.replace(/\.[^.]+$/, ""), width: Math.max(16, imp.width), height: Math.max(16, imp.height), background: null }, "vector");
    }
    const st = useApp.getState(), v = useVector.getState();
    const doc = st.doc!;
    const ab = doc.artboards.find((a) => a.id === v.artboardId) ?? doc.artboards[0];
    const before = doc.layers.length;
    st.commit("Importar SVG", (d) => placeImportedLayers(d, imp, ab));
    const ids = useApp.getState().doc!.layers.slice(before).map((l) => l.id);
    selectIds(ids);
    app.toast(`SVG importado: ${ids.length} objeto${ids.length === 1 ? "" : "s"}` + (imp.skipped.length ? ` (se omitió: ${imp.skipped.join(", ")})` : ""));
  } catch (e) { app.toast((e as Error).message || "No se pudo importar el SVG.", "error"); }
}

export async function exportSvgFile(artboardId?: string) {
  const app = useApp.getState();
  if (!app.doc) return;
  try {
    const ab = artboardId ? app.doc.artboards.find((a) => a.id === artboardId) : undefined;
    const svg = exportSvg(app.doc, { artboardId, measure: measureRun, rasterText: (l) => rasterText(app.doc!, l) });
    const name = ab && app.doc.artboards.length > 1 ? `${app.doc.name} - ${ab.name}` : app.doc.name;
    if (await saveFile({ blob: new Blob([svg], { type: "image/svg+xml" }), defaultName: `${name}.svg`, filterName: "SVG", extensions: ["svg"] })) app.toast("Exportado como SVG");
  } catch { app.toast("No se pudo exportar el SVG.", "error"); }
}

/** Dibuja una capa sola (sin opacidad ni mezcla: el PDF las aplica) y devuelve sus píxeles para incrustarla. */
export async function rasterizeLayer(doc: StudioDocument, l: Layer) {
  const pad = l.fx ? 80 : 4;
  const b = layerBounds(l);
  const x = Math.floor(b.x - pad), y = Math.floor(b.y - pad), w = Math.ceil(b.width + 2 * pad), h = Math.ceil(b.height + 2 * pad);
  if (w < 1 || h < 1) return null;
  const k = Math.min(2, 4096 / Math.max(w, h));
  const pxW = Math.max(1, Math.round(w * k)), pxH = Math.max(1, Math.round(h * k));
  const c = createCanvas(pxW, pxH); const ctx = c.getContext("2d")!;
  ctx.scale(pxW / w, pxH / h); ctx.translate(-x, -y);
  const single = { ...doc, groups: undefined, layers: [{ ...l, opacity: 1, blendMode: "normal" as const, groupId: null }], background: null, width: Math.max(doc.width, x + w), height: Math.max(doc.height, y + h) };
  renderDocument(ctx, single, { transparent: true });
  return { x, y, width: w, height: h, pxW, pxH, rgba: ctx.getImageData(0, 0, pxW, pxH).data };
}

/** Exporta una mesa (o todo el lienzo) como PDF vectorial. */
/** El PDF del documento (o de una mesa), con texto y vectores reales. */
export async function pdfOf(doc: StudioDocument, artboardId?: string) {
  await ensureAssets(doc);
  const cmyk = doc.colorMode === "cmyk" ? await cmykVector(doc, undefined, !artboardId) : undefined;
  return encodePdfVector(doc, { artboardId, cmyk, deflate, title: doc.name, rasterize: (l) => rasterizeLayer(doc, l), fontFor: fontForLayer, textLayout: pdfTextLayout });
}

export async function exportPdfFile(artboardId?: string) {
  const app = useApp.getState();
  if (!app.doc) return;
  try {
    const doc = app.doc;
    const ab = artboardId ? doc.artboards.find((a) => a.id === artboardId) : undefined;
    const r = await pdfOf(doc, ab?.id);
    const name = ab && doc.artboards.length > 1 ? `${doc.name} - ${ab.name}` : doc.name;
    if (await saveFile({ blob: new Blob([r.bytes as BlobPart], { type: "application/pdf" }), defaultName: `${name}.pdf`, filterName: "PDF", extensions: ["pdf"] }))
      app.toast(`PDF exportado: ${r.vectorLayers} capas vectoriales${r.textLayers ? `, ${r.textLayers} de texto real` : ""}${r.rasterLayers ? ` y ${r.rasterLayers} como imagen (fotos, efectos o texto sin tipografía incrustable)` : ""}.${r.notes.length ? " " + r.notes[0] : ""}`);
  } catch { app.toast("No se pudo exportar el PDF.", "error"); }
}

/** Exporta las páginas del documento (con su página maestra y los números ya puestos) en un solo PDF. */
export async function exportBookPdf(pageIds?: string[]) {
  const app = useApp.getState();
  if (!app.doc) return;
  try {
    const doc = app.doc; await ensureAssets(doc);
    const pages = pdfPages(doc, pageIds); if (!pages.length) return;
    const cmyk = doc.colorMode === "cmyk" ? { convert: rgbToCmykBytes } : undefined;
    const r = await encodePdfVector(doc, { pages, cmyk, deflate, title: doc.name, rasterize: (l) => rasterizeLayer(doc, l), fontFor: fontForLayer, textLayout: pdfTextLayout });
    if (await saveFile({ blob: new Blob([r.bytes as BlobPart], { type: "application/pdf" }), defaultName: `${doc.name}.pdf`, filterName: "PDF", extensions: ["pdf"] }))
      app.toast(`PDF de ${pages.length} ${pages.length === 1 ? "página" : "páginas"} exportado${r.textLayers ? `, con ${r.textLayers} textos reales` : ""}.${r.notes.length ? " " + r.notes[0] : ""}`);
  } catch { app.toast("No se pudo exportar el PDF.", "error"); }
}

// ---------- Operaciones de trazado ----------

type PathL = Extract<Layer, { kind: "path" }>;
const selectedPaths = (): PathL[] => {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc) return [];
  const doc = v.sel.reduce((acc, id) => shapeToPath(acc, id), app.doc);
  return doc.layers.filter((l): l is PathL => l.kind === "path" && v.sel.includes(l.id));
};
/** Reemplaza subtrazados de una capa y reajusta su caja (x, y) como hacen los booleanos. */
function withSubpaths(l: PathL, abs: Subpath[], patch: Partial<PathL> = {}): PathL {
  const b = boundsOf(abs);
  return { ...l, ...patch, x: b.x, y: b.y, subpaths: transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]) };
}
function replacePaths(label: string, fn: (l: PathL) => PathL | null) {
  const app = useApp.getState(), v = useVector.getState();
  const targets = selectedPaths();
  if (!app.doc || !targets.length) return app.toast("Selecciona un trazado o una forma.", "info");
  let changed = 0;
  app.commit(label, (d0) => {
    const d = v.sel.reduce((acc, id) => shapeToPath(acc, id), d0);
    const layers = d.layers.map((l) => {
      if (l.kind !== "path" || !v.sel.includes(l.id)) return l;
      const r = fn(l);
      if (r) changed++;
      return r ?? l;
    });
    return { ...d, layers, updatedAt: Date.now() };
  });
  if (!changed) app.toast("No hay nada que cambiar en la selección.", "info");
}

/** Contorno de trazo: el trazo pasa a ser una forma rellena con el color del trazo. */
export function outlineStrokeSelection() {
  replacePaths("Contorno de trazo", (l) => {
    if (!l.stroke || l.strokeWidth <= 0) return null;
    const out = outlineStroke(l);
    if (!out.length) return null;
    const fill = typeof l.stroke === "string" || typeof l.stroke === "object" ? l.stroke : "#000000";
    return withSubpaths(l, transformSubpaths(out, [1, 0, 0, 1, l.x, l.y]), { fill, stroke: null, strokeWidth: 0, fillRule: l.widths?.length ? "nonzero" : "evenodd", dash: [], widths: undefined });
  });
}
/** Desplazar trazado: copia ensanchada o encogida de los trazados cerrados. */
export function offsetSelection(distance: number) {
  replacePaths(`Desplazar trazado ${distance > 0 ? "+" : ""}${distance} px`, (l) => {
    const out = offsetSubpaths(l.subpaths, distance);
    if (!out.length) return null;
    return withSubpaths(l, transformSubpaths(out, [1, 0, 0, 1, l.x, l.y]), { fillRule: "evenodd" });
  });
}
export function simplifySelection(tolerance: number) {
  replacePaths("Simplificar trazado", (l) => {
    const before = l.subpaths.reduce((n, s) => n + s.nodes.length, 0);
    const subs = l.subpaths.map((s) => simplifySubpath(s, tolerance));
    if (subs.reduce((n, s) => n + s.nodes.length, 0) >= before) return null;
    return { ...l, subpaths: subs };
  });
}
/** Tijeras: corta los trazados en los nodos seleccionados. */
export function cutSelectedNodes() {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.nodes.length) return app.toast("Selecciona uno o más nodos con la Selección directa.", "info");
  app.commit("Cortar trazado", (d) => {
    const layers: Layer[] = [];
    for (const l of d.layers) {
      const mine = v.nodes.filter((r) => r.layerId === l.id);
      if (!mine.length || l.kind !== "path") { layers.push(l); continue; }
      const subs: Subpath[] = [];
      l.subpaths.forEach((sp, si) => {
        const idx = mine.filter((r) => r.sub === si).map((r) => r.idx);
        subs.push(...(idx.length ? cutAtNodes(sp, idx) : [sp]));
      });
      layers.push({ ...l, subpaths: subs, fill: subs.every((s) => s.closed) ? l.fill : null });
    }
    return { ...d, layers, updatedAt: Date.now() };
  });
  v.setNodes([]);
}

// ---------- Texto a trazados ----------

/** Cada texto seleccionado gana una copia en trazados justo encima; el original queda oculto, no se borra. */
export async function textSelectionToPaths() {
  const app = useApp.getState(), v = useVector.getState();
  const texts = app.doc ? selectedLayers(app.doc, v.sel).filter((l) => l.kind === "text") : [];
  if (!texts.length) return app.toast("Selecciona un texto para convertirlo en trazado.", "info");
  const { textToPathLayers, canvasSubstitutesInter, TextToPathError } = await import("./textToPath");
  try {
    const made = new Map(await Promise.all(texts.map(async (t) => [t.id, await textToPathLayers(t as TextLayer)] as const)));
    app.commit("Convertir texto en trazado", (d) => ({
      ...d,
      layers: d.layers.flatMap((l) => (made.has(l.id) ? [{ ...l, visible: false }, ...made.get(l.id)!] : [l])),
      updatedAt: Date.now(),
    }));
    selectIds([...made.values()].flat().map((l) => l.id));
    app.toast(
      texts.some((t) => canvasSubstitutesInter(t as TextLayer))
        ? "Texto convertido con la letra Inter. Este equipo no la tiene instalada y mostraba otra parecida, así que puede verse distinto. El original quedó oculto en Capas."
        : "Texto convertido en trazado. El texto original quedó oculto en Capas.",
    );
  } catch (e) {
    app.toast(e instanceof TextToPathError ? e.message : "No se pudo convertir el texto.", "error");
  }
}

// ---------- Símbolos ----------

/** Convierte los trazados seleccionados en un símbolo; la selección pasa a ser su primera instancia. */
export function makeSymbolFromSelection(name: string) {
  const app = useApp.getState(), v = useVector.getState();
  if (!app.doc || !v.sel.length) return app.toast("Selecciona uno o más trazados para crear un símbolo.", "info");
  if (!selectedLayers(app.doc, v.sel).some((l) => l.kind === "path")) return app.toast("Los símbolos se hacen con trazados (convierte las formas con Objeto ▸ Convertir en trazado).", "info");
  let ids: string[] = [];
  app.commit("Crear símbolo", (d) => { const r = createSymbol(d, expandGroups(d, v.sel), name); ids = r.groupId ? instanceLayers(r.doc, r.groupId).map((l) => l.id) : []; return r.doc; });
  if (ids.length) { selectIds(ids); app.toast("Símbolo creado. Insértalo las veces que quieras desde la lista."); }
}

/** Pone una instancia nueva del símbolo en el centro de la primera mesa (o del documento). */
export function placeSymbol(symbolId: string) {
  const app = useApp.getState(); const def = app.doc ? getSymbol(app.doc, symbolId) : undefined; if (!app.doc || !def) return;
  const ab = artboardBounds(app.doc); const cx = ab.width ? ab.x + ab.width / 2 : app.doc.width / 2, cy = ab.height ? ab.y + ab.height / 2 : app.doc.height / 2;
  let ids: string[] = [];
  app.commit("Insertar símbolo", (d) => { const r = insertInstance(d, symbolId, Math.round(cx - def.width / 2), Math.round(cy - def.height / 2)); ids = r.ids; return r.doc; });
  selectIds(ids);
}

/** Instancia seleccionada (si la selección es una sola instancia de un símbolo). */
export function selectedInstance(doc: StudioDocument | null, sel: string[]): { groupId: string; symbolId: string } | null {
  if (!doc || !sel.length) return null;
  const first = instanceOf(doc, sel[0]); if (!first) return null;
  return sel.every((id) => instanceOf(doc, id)?.groupId === first.groupId) ? first : null;
}

/** El dibujo de la instancia seleccionada pasa a ser el del símbolo y todas las instancias se actualizan. */
export function updateSymbolFromSelection() {
  const app = useApp.getState(), v = useVector.getState(); const inst = selectedInstance(app.doc, v.sel);
  if (!inst) return app.toast("Selecciona una instancia del símbolo para actualizarlo.", "info");
  let updated = 0;
  app.commit("Actualizar símbolo", (d) => { const r = redefineSymbol(d, inst.groupId); updated = r.updated; return r.doc; });
  app.toast(updated ? `Símbolo actualizado en ${updated} instancia${updated === 1 ? "" : "s"} más` : "Símbolo actualizado (no hay otras instancias)");
}

export function detachSelectedInstance() {
  const app = useApp.getState(), v = useVector.getState(); const inst = selectedInstance(app.doc, v.sel);
  if (!inst) return app.toast("Selecciona una instancia para separarla.", "info");
  app.commit("Separar instancia", (d) => detachSymbolInstance(d, inst.groupId));
}

export const removeSymbol = (id: string) => useApp.getState().commit("Eliminar símbolo", (d) => deleteSymbol(d, id));
export const renameSymbolTo = (id: string, name: string) => useApp.getState().commit("Renombrar símbolo", (d) => renameSymbol(d, id, name));
