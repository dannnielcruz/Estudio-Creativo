import { patchStyled } from "../textruns";
import { uid } from "../ids";
import { newShapeLayer, newTextLayer } from "../document";
import type { Artboard, Layer, StudioDocument, TextLayer } from "../types";
import { brandOf, brandRoles } from "./brand";
import { artboardRight, cloneLayers, contentOf, layersInArtboard, removeArtboardWithLayers } from "./social";

/** Documento de varias páginas (M1, ADR 0052): páginas = mesas en orden, páginas maestras, estilos de párrafo y tablas. Todo se dibuja con las capas comunes. */

export interface ParagraphStyle {
  id: string; name: string;
  fontFamily: string; fontSize: number; bold: boolean; italic: boolean; underline: boolean;
  color: string; align: "left" | "center" | "right"; lineHeight: number; letterSpacing: number;
}
export interface BookData {
  /** Orden de lectura de las páginas (ids de mesa). Las mesas que falten se agregan al final. */
  pages: string[];
  /** Mesas que son páginas maestras (no son páginas del documento). */
  masters: string[];
  /** Maestra que usan las páginas sin una propia. */
  defaultMaster: string | null;
  /** Maestra por página (null = ninguna). */
  pageMaster: Record<string, string | null>;
  /** Número de la primera página. */
  startNumber: number;
}
export interface TableSpec {
  id: string; name: string; artboardId: string; x: number; y: number;
  colW: number[]; rowH: number; cells: string[][];
  header: boolean; zebra: boolean;
  fontFamily: string; fontSize: number;
  headerFill: string; headerColor: string; bodyColor: string; line: string; zebraFill: string;
}
export const emptyBook = (): BookData => ({ pages: [], masters: [], defaultMaster: null, pageMaster: {}, startNumber: 1 });
export const bookOf = (doc: Pick<StudioDocument, "content">): BookData => contentOf(doc).book ?? emptyBook();
export const paragraphStylesOf = (doc: Pick<StudioDocument, "content">): ParagraphStyle[] => contentOf(doc).paragraphStyles ?? [];
export const tablesOf = (doc: Pick<StudioDocument, "content">): TableSpec[] => contentOf(doc).tables ?? [];

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
const withContent = (doc: StudioDocument, fn: (c: ReturnType<typeof contentOf>) => ReturnType<typeof contentOf>): StudioDocument => touch({ ...doc, content: fn(contentOf(doc)) });
const withBook = (doc: StudioDocument, fn: (b: BookData) => BookData): StudioDocument => withContent(doc, (c) => ({ ...c, book: fn(c.book ?? emptyBook()) }));

// ---------- Páginas y maestras ----------

/** Páginas del documento, en orden (excluye las maestras). */
export function bookPages(doc: StudioDocument): Artboard[] {
  const b = bookOf(doc); const masters = new Set(b.masters);
  const byId = new Map(doc.artboards.map((a) => [a.id, a]));
  const ordered = b.pages.filter((id) => byId.has(id) && !masters.has(id));
  const seen = new Set(ordered);
  const rest = doc.artboards.filter((a) => !masters.has(a.id) && !seen.has(a.id));
  return [...ordered, ...rest.map((a) => a.id)].map((id) => byId.get(id)!);
}
export const bookMasters = (doc: StudioDocument): Artboard[] => bookOf(doc).masters.map((id) => doc.artboards.find((a) => a.id === id)).filter((a): a is Artboard => !!a);
export const pageNumber = (doc: StudioDocument, pageId: string): number => bookPages(doc).findIndex((a) => a.id === pageId) + bookOf(doc).startNumber;
export function masterOf(doc: StudioDocument, pageId: string): Artboard | null {
  const b = bookOf(doc); const id = pageId in b.pageMaster ? b.pageMaster[pageId] : b.defaultMaster;
  return id ? bookMasters(doc).find((m) => m.id === id) ?? null : null;
}

/** Mesa nueva a la derecha de todo (hereda el tamaño de la última página). */
function newBoard(doc: StudioDocument, name: string, size: { width: number; height: number }): Artboard {
  return { id: uid("ab"), name, x: artboardRight(doc) + 120, y: 0, width: size.width, height: size.height };
}

/** Agrega una página al final (o copia de otra, con su contenido). */
export function addBookPage(doc: StudioDocument, o: { copyOf?: string; width?: number; height?: number } = {}): { doc: StudioDocument; page: Artboard } {
  const pages = bookPages(doc);
  const src = o.copyOf ? doc.artboards.find((a) => a.id === o.copyOf) : undefined;
  const last = pages[pages.length - 1] ?? doc.artboards[0];
  const size = { width: o.width ?? src?.width ?? last?.width ?? 794, height: o.height ?? src?.height ?? last?.height ?? 1123 };
  const page = newBoard(doc, `Página ${pages.length + 1}`, size);
  const copies = src ? cloneLayers(layersInArtboard(doc, src), page.x - src.x, page.y - src.y) : [];
  let next: StudioDocument = { ...doc, artboards: [...doc.artboards, page], layers: [...doc.layers, ...copies] };
  next = withBook(next, (b) => ({ ...b, pages: [...bookPages(doc).map((a) => a.id), page.id], pageMaster: src && o.copyOf && o.copyOf in b.pageMaster ? { ...b.pageMaster, [page.id]: b.pageMaster[o.copyOf] } : b.pageMaster }));
  return { doc: next, page };
}

export function removeBookPage(doc: StudioDocument, pageId: string): StudioDocument {
  if (bookPages(doc).length <= 1 || !bookPages(doc).some((a) => a.id === pageId)) return doc;
  const next = removeArtboardWithLayers(doc, pageId);
  return withBook(next, (b) => { const { [pageId]: _gone, ...pm } = b.pageMaster; return { ...b, pages: b.pages.filter((p) => p !== pageId), pageMaster: pm }; });
}

export function moveBookPage(doc: StudioDocument, pageId: string, to: number): StudioDocument {
  const ids = bookPages(doc).map((a) => a.id); const from = ids.indexOf(pageId); if (from < 0) return doc;
  ids.splice(from, 1); ids.splice(Math.max(0, Math.min(ids.length, to)), 0, pageId);
  return withBook(doc, (b) => ({ ...b, pages: ids }));
}

/** Crea una página maestra con número de página `{pagina}` al pie. Si no hay otra, queda como maestra predeterminada. */
export function addMaster(doc: StudioDocument, name?: string): { doc: StudioDocument; master: Artboard } {
  const pages = bookPages(doc); const ref = pages[0] ?? doc.artboards[0];
  const m = newBoard(doc, name ?? `Maestra ${bookMasters(doc).length + 1}`, { width: ref?.width ?? 794, height: ref?.height ?? 1123 });
  const kit = brandRoles(brandOf(doc));
  const layers: Layer[] = [
    newShapeLayer({ x: m.x + 48, y: m.y + m.height - 72, width: m.width - 96, height: 1, fill: kit.dark, name: "Filete del pie", opacity: 0.25 }),
    newTextLayer({ x: m.x + m.width - 120, y: m.y + m.height - 56, text: "{pagina}", fontSize: 16, color: kit.dark, align: "right", name: "Número de página", boxWidth: 72 }),
  ];
  let next: StudioDocument = { ...doc, artboards: [...doc.artboards, m], layers: [...doc.layers, ...layers] };
  const has = bookOf(doc).defaultMaster;
  next = withBook(next, (b) => ({ ...b, pages: pages.map((a) => a.id), masters: [...b.masters, m.id], defaultMaster: has ?? m.id }));
  return { doc: next, master: m };
}
export function removeMaster(doc: StudioDocument, id: string): StudioDocument {
  if (!bookOf(doc).masters.includes(id)) return doc;
  const ab = doc.artboards.find((a) => a.id === id); if (!ab) return doc;
  const drop = new Set(layersInArtboard(doc, ab).map((l) => l.id));
  const pm = Object.fromEntries(Object.entries(bookOf(doc).pageMaster).filter(([, v]) => v !== id));
  const base: StudioDocument = { ...doc, artboards: doc.artboards.filter((a) => a.id !== id), layers: doc.layers.filter((l) => !drop.has(l.id)) };
  return withBook(base, (b) => ({ ...b, pages: bookPages(doc).map((a) => a.id), masters: b.masters.filter((m) => m !== id), defaultMaster: b.defaultMaster === id ? null : b.defaultMaster, pageMaster: pm }));
}
export const setDefaultMaster = (doc: StudioDocument, id: string | null) => withBook(doc, (b) => ({ ...b, pages: bookPages(doc).map((a) => a.id), defaultMaster: id }));
export const setPageMaster = (doc: StudioDocument, pageId: string, id: string | null | undefined): StudioDocument =>
  withBook(doc, (b) => { const pm = { ...b.pageMaster }; if (id === undefined) delete pm[pageId]; else pm[pageId] = id; return { ...b, pages: bookPages(doc).map((a) => a.id), pageMaster: pm }; });
export const setStartNumber = (doc: StudioDocument, n: number) => withBook(doc, (b) => ({ ...b, pages: bookPages(doc).map((a) => a.id), startNumber: Math.max(0, Math.min(9999, Math.round(n) || 1)) }));

const fillTokens = (s: string, n: number, total: number) => s.replace(/\{pagina\}/gi, String(n)).replace(/\{paginas\}/gi, String(total));

/** Documento con las capas de la maestra de la página puestas detrás de las suyas (y los números ya sustituidos). Para dibujar o exportar la página. */
export function withMaster(doc: StudioDocument, pageId: string): StudioDocument {
  const page = doc.artboards.find((a) => a.id === pageId); const m = page && masterOf(doc, pageId); if (!page || !m) return doc;
  const n = pageNumber(doc, pageId), total = bookPages(doc).length;
  const clones = cloneLayers(layersInArtboard(doc, m), page.x - m.x, page.y - m.y).map((l) => (l.kind === "text" ? patchStyled(l, { text: fillTokens(l.text, n, total) }) as Layer : l));
  return { ...doc, layers: [...clones, ...doc.layers] };
}
/** Documentos por página para un PDF multipágina. */
export function pdfPages(doc: StudioDocument, pageIds?: string[]): { artboardId: string; doc: StudioDocument }[] {
  const all = bookPages(doc); const want = pageIds ? all.filter((a) => pageIds.includes(a.id)) : all;
  return want.map((a) => ({ artboardId: a.id, doc: withMaster(doc, a.id) }));
}

// ---------- Estilos de párrafo ----------

export function newParagraphStyle(doc: StudioDocument, p: Partial<ParagraphStyle> = {}): ParagraphStyle {
  const kit = brandOf(doc); const roles = brandRoles(kit);
  return { id: uid("pstyle"), name: "Estilo", fontFamily: kit.fonts.body, fontSize: 18, bold: false, italic: false, underline: false, color: roles.dark, align: "left", lineHeight: 1.4, letterSpacing: 0, ...p };
}
/** Estilos básicos (título, subtítulo, cuerpo, pie) con las fuentes y colores del kit de marca. */
export function defaultParagraphStyles(doc: StudioDocument): ParagraphStyle[] {
  const kit = brandOf(doc); const r = brandRoles(kit);
  return [
    newParagraphStyle(doc, { name: "Título", fontFamily: kit.fonts.heading, fontSize: 48, bold: true, lineHeight: 1.1, color: r.dark }),
    newParagraphStyle(doc, { name: "Subtítulo", fontFamily: kit.fonts.heading, fontSize: 28, lineHeight: 1.2, color: r.primary }),
    newParagraphStyle(doc, { name: "Cuerpo", fontFamily: kit.fonts.body, fontSize: 16, lineHeight: 1.5, color: r.dark }),
    newParagraphStyle(doc, { name: "Pie de foto", fontFamily: kit.fonts.body, fontSize: 12, italic: true, lineHeight: 1.3, color: r.dark }),
  ];
}
export const addParagraphStyle = (doc: StudioDocument, s: ParagraphStyle) => withContent(doc, (c) => ({ ...c, paragraphStyles: [...(c.paragraphStyles ?? []), s].slice(0, 100) }));
export const removeParagraphStyle = (doc: StudioDocument, id: string): StudioDocument => {
  const layers = doc.layers.map((l) => (l.kind === "text" && l.styleId === id ? ({ ...l, styleId: undefined } as Layer) : l));
  return withContent({ ...doc, layers }, (c) => ({ ...c, paragraphStyles: (c.paragraphStyles ?? []).filter((s) => s.id !== id) }));
};
const styleProps = (s: ParagraphStyle): Partial<TextLayer> => ({ fontFamily: s.fontFamily, fontSize: s.fontSize, bold: s.bold, italic: s.italic, underline: s.underline, color: s.color, align: s.align, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing });

/** Aplica un estilo a capas de texto y las deja vinculadas a él. */
export function applyParagraphStyle(doc: StudioDocument, layerIds: string[], styleId: string): StudioDocument {
  const s = paragraphStylesOf(doc).find((x) => x.id === styleId); if (!s) return doc;
  const ids = new Set(layerIds);
  return touch({ ...doc, layers: doc.layers.map((l) => (l.kind === "text" && ids.has(l.id) ? ({ ...l, ...styleProps(s), styleId } as Layer) : l)) });
}
/** Cambia el estilo y lo propaga a todo el texto vinculado. */
export function updateParagraphStyle(doc: StudioDocument, id: string, patch: Partial<Omit<ParagraphStyle, "id">>): StudioDocument {
  const list = paragraphStylesOf(doc); const cur = list.find((s) => s.id === id); if (!cur) return doc;
  const next = { ...cur, ...patch };
  const base = withContent(doc, (c) => ({ ...c, paragraphStyles: list.map((s) => (s.id === id ? next : s)) }));
  return { ...base, layers: base.layers.map((l) => (l.kind === "text" && l.styleId === id ? ({ ...l, ...styleProps(next) } as Layer) : l)) };
}
/** Crea un estilo con el aspecto de una capa de texto y la vincula. */
export function styleFromLayer(doc: StudioDocument, layerId: string, name: string): { doc: StudioDocument; style: ParagraphStyle | null } {
  const l = doc.layers.find((x) => x.id === layerId); if (!l || l.kind !== "text") return { doc, style: null };
  const style = newParagraphStyle(doc, { name, fontFamily: l.fontFamily, fontSize: l.fontSize, bold: l.bold, italic: l.italic, underline: !!l.underline, color: l.color, align: l.align, lineHeight: l.lineHeight ?? 1.2, letterSpacing: l.letterSpacing ?? 0 });
  const withStyle = addParagraphStyle(doc, style);
  return { doc: { ...withStyle, layers: withStyle.layers.map((x) => (x.id === layerId ? ({ ...x, styleId: style.id } as Layer) : x)) }, style };
}
export const detachParagraphStyle = (doc: StudioDocument, layerIds: string[]): StudioDocument => { const ids = new Set(layerIds); return touch({ ...doc, layers: doc.layers.map((l) => (l.kind === "text" && ids.has(l.id) ? ({ ...l, styleId: undefined } as Layer) : l)) }); };

// ---------- Tablas ----------

export function newTable(doc: StudioDocument, artboardId: string, o: { rows?: number; cols?: number } = {}): TableSpec {
  const ab = doc.artboards.find((a) => a.id === artboardId); const r = brandRoles(brandOf(doc));
  const rows = Math.max(1, Math.min(60, o.rows ?? 4)), cols = Math.max(1, Math.min(12, o.cols ?? 3));
  const width = Math.max(120, (ab?.width ?? 600) - 96); const cw = Math.floor(width / cols);
  const cells = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? `Columna ${j + 1}` : "")));
  return { id: uid("table"), name: "Tabla", artboardId, x: (ab?.x ?? 0) + 48, y: (ab?.y ?? 0) + 96, colW: Array.from({ length: cols }, () => cw), rowH: 40, cells, header: true, zebra: true,
    fontFamily: brandOf(doc).fonts.body, fontSize: 15, headerFill: r.primary, headerColor: r.light, bodyColor: r.dark, line: r.dark, zebraFill: r.light };
}

/** Capas de una tabla: un fondo por celda y un texto por celda con contenido. Todas con el mismo groupId. */
export function tableLayers(t: TableSpec): Layer[] {
  const out: Layer[] = []; let y = t.y; const pad = 10;
  t.cells.forEach((row, i) => {
    let x = t.x; const head = t.header && i === 0;
    row.forEach((text, j) => {
      const w = t.colW[j] ?? 100;
      const fill = head ? t.headerFill : t.zebra && i % 2 === 0 ? t.zebraFill : null;
      out.push(newShapeLayer({ x, y, width: w, height: t.rowH, fill, stroke: t.line, strokeWidth: 1, name: `Celda ${i + 1}·${j + 1}`, groupId: t.id }));
      if (text) out.push(newTextLayer({ x: x + pad, y: y + Math.max(0, (t.rowH - t.fontSize * 1.2) / 2), text, fontFamily: t.fontFamily, fontSize: t.fontSize, bold: head, color: head ? t.headerColor : t.bodyColor, boxWidth: Math.max(10, w - pad * 2), name: `Texto ${i + 1}·${j + 1}`, groupId: t.id }));
      x += w;
    });
    y += t.rowH;
  });
  return out;
}
export const tableSize = (t: TableSpec) => ({ width: t.colW.reduce((a, b) => a + b, 0), height: t.cells.length * t.rowH });

/** Inserta o rehace una tabla (reemplaza las capas del mismo id). */
export function upsertTable(doc: StudioDocument, t: TableSpec): StudioDocument {
  const rows = t.cells.length;
  const fixed: TableSpec = { ...t, cells: t.cells.map((r) => Array.from({ length: t.colW.length }, (_, j) => r[j] ?? "")), rowH: Math.max(16, Math.min(400, t.rowH)), name: t.name || "Tabla" };
  void rows;
  const kept = doc.layers.filter((l) => l.groupId !== t.id);
  const idx = doc.layers.findIndex((l) => l.groupId === t.id);
  const layers = tableLayers(fixed);
  const merged = idx < 0 ? [...kept, ...layers] : [...kept.slice(0, idx), ...layers, ...kept.slice(idx)];
  let next: StudioDocument = { ...doc, layers: merged };
  const gid = fixed.id;
  const groups = [...(doc.groups ?? []).filter((g) => g.id !== gid), { id: gid, name: fixed.name }];
  next = { ...next, groups };
  const list = tablesOf(doc); const exists = list.some((x) => x.id === fixed.id);
  return withContent(next, (c) => ({ ...c, tables: exists ? list.map((x) => (x.id === fixed.id ? fixed : x)) : [...list, fixed].slice(0, 100) }));
}
export function removeTable(doc: StudioDocument, id: string): StudioDocument {
  const base: StudioDocument = { ...doc, layers: doc.layers.filter((l) => l.groupId !== id), groups: (doc.groups ?? []).filter((g) => g.id !== id) };
  return withContent(base, (c) => ({ ...c, tables: (c.tables ?? []).filter((t) => t.id !== id) }));
}
/** Pega texto de una hoja de cálculo (tabuladores / comas) a una tabla. */
export function parseTableText(text: string): string[][] {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.length);
  const sep = lines.some((l) => l.includes("\t")) ? "\t" : ",";
  return lines.slice(0, 60).map((l) => l.split(sep).slice(0, 12).map((c) => c.trim()));
}

