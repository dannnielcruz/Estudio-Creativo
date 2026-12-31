import { cleanMerges } from "./book";
import { normalizeDecks, type Deck } from "./decks";
import { patchStyled } from "../textruns";
import { uid } from "../ids";
import { updateLayer } from "../document";
import type { Artboard, Layer, StudioDocument } from "../types";
import { brandOf } from "./brand";
import { SOCIAL_FORMATS, formatById, platformLabel, safeRect, type SocialFormat } from "./formats";
import { buildTemplate, templateById } from "./templates";
import type { Box } from "../path";
import { approxBox } from "./text";
import type { BookData, ParagraphStyle, TableSpec } from "./book";
import { normalizeProfile, type ProfileData } from "./profile";
import { MAX_SLIDES, carouselOfSlide, layoutStrip, shiftSpan, spanIds, stripOrigin, visibleLayers } from "./carousel";

export interface Carousel {
  id: string; name: string; formatId: string; slideIds: string[];
  /** Texto de la publicación y etiquetas. */
  caption?: string; hashtags?: string;
  /** Texto alternativo por lámina (id de mesa). */
  alt?: Record<string, string>;
  /** Capas que cruzan entre láminas: ancladas a la tira, no a una lámina (ADR 0060). */
  span?: string[];
  /** Mesa maestra que comparten las láminas, y láminas que no la usan. */
  masterId?: string; noMaster?: string[];
}
export interface IconProject { id: string; name: string; artboardId: string; template: string }
/** Datos del espacio Contenido: solo referencias (mesas, plantillas); el dibujo vive en `layers`/`artboards` (ADR 0007). */
export interface ContentData { carousels: Carousel[]; icons: IconProject[]; book?: BookData; paragraphStyles?: ParagraphStyle[]; tables?: TableSpec[]; profile?: ProfileData; decks?: Deck[] }
export const emptyContent = (): ContentData => ({ carousels: [], icons: [] });
export const contentOf = (doc: Pick<StudioDocument, "content">): ContentData => doc.content ?? emptyContent();

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
const withContent = (doc: StudioDocument, fn: (c: ContentData) => ContentData): StudioDocument => touch({ ...doc, content: fn(contentOf(doc)) });

/** Valida lo que vino del archivo: descarta referencias a mesas que ya no existen. */
export function normalizeContent(raw: any, doc: Pick<StudioDocument, "artboards"> & { assets?: StudioDocument["assets"] }): ContentData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const ids = new Set(doc.artboards.map((a) => a.id));
  const s = (v: unknown, max: number, def: string) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : def);
  const carousels: Carousel[] = (Array.isArray(raw.carousels) ? raw.carousels : []).slice(0, 50).filter((c: any) => c && Array.isArray(c.slideIds))
    .map((c: any) => ({ id: s(c.id, 100, uid("car")), name: s(c.name, 100, "Carrusel"), formatId: s(c.formatId, 60, "ig-carousel"),
      slideIds: (c.slideIds as unknown[]).filter((x): x is string => typeof x === "string" && ids.has(x)).slice(0, MAX_SLIDES), ...carouselExtras(c, ids) }))
    .filter((c: Carousel) => c.slideIds.length > 0);
  const icons: IconProject[] = (Array.isArray(raw.icons) ? raw.icons : []).slice(0, 200).filter((i: any) => i && typeof i.artboardId === "string" && ids.has(i.artboardId))
    .map((i: any) => ({ id: s(i.id, 100, uid("icon")), name: s(i.name, 100, "Ícono"), artboardId: i.artboardId, template: s(i.template, 40, "app-ios") }));
  const out: ContentData = { carousels, icons };
  const book = normalizeBook(raw.book, ids); if (book) out.book = book;
  const styles = normalizeParagraphStyles(raw.paragraphStyles); if (styles.length) out.paragraphStyles = styles;
  const tables = normalizeTables(raw.tables, ids); if (tables.length) out.tables = tables;
  const profile = normalizeProfile(raw.profile, { assets: doc.assets ?? {}, artboards: ids }); if (profile) out.profile = profile;
  const decks = normalizeDecks(raw.decks, ids); if (decks.length) out.decks = decks;
  return out;
}

/** Campos opcionales del carrusel: solo entra lo que apunta a algo que existe y tiene un tamaño razonable. */
function carouselExtras(c: any, ids: Set<string>): Partial<Carousel> {
  const out: Partial<Carousel> = {};
  const slides = new Set((c.slideIds as unknown[]).filter((x): x is string => typeof x === "string" && ids.has(x)));
  if (typeof c.caption === "string" && c.caption) out.caption = c.caption.slice(0, 10_000);
  if (typeof c.hashtags === "string" && c.hashtags) out.hashtags = c.hashtags.slice(0, 4000);
  if (c.alt && typeof c.alt === "object") {
    const alt = Object.fromEntries(Object.entries(c.alt).filter((e): e is [string, string] => slides.has(e[0]) && typeof e[1] === "string" && !!e[1]).map(([k, v]) => [k, v.slice(0, 2000)]));
    if (Object.keys(alt).length) out.alt = alt;
  }
  const span = Array.isArray(c.span) ? c.span.filter((x: unknown): x is string => typeof x === "string" && x.length <= 100).slice(0, 200) : [];
  if (span.length) out.span = span;
  if (typeof c.masterId === "string" && ids.has(c.masterId) && !slides.has(c.masterId)) out.masterId = c.masterId;
  const off = Array.isArray(c.noMaster) ? c.noMaster.filter((x: unknown): x is string => typeof x === "string" && slides.has(x)) : [];
  if (off.length) out.noMaster = off;
  return out;
}

const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
const str = (v: unknown, def: string, max = 200) => (typeof v === "string" && v.length <= max ? v : def);
const color = (v: unknown, def: string) => (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : def);

function normalizeBook(raw: any, ids: Set<string>): BookData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ids.has(x)).slice(0, 500) : []);
  const masters = list(raw.masters); const ms = new Set(masters);
  const pageMaster: Record<string, string | null> = {};
  if (raw.pageMaster && typeof raw.pageMaster === "object") for (const [k, v] of Object.entries(raw.pageMaster).slice(0, 500)) if (ids.has(k) && (v === null || (typeof v === "string" && ms.has(v)))) pageMaster[k] = v as string | null;
  return { pages: list(raw.pages), masters, defaultMaster: typeof raw.defaultMaster === "string" && ms.has(raw.defaultMaster) ? raw.defaultMaster : null, pageMaster, startNumber: Math.round(num(raw.startNumber, 1, 0, 9999)) };
}
function normalizeParagraphStyles(raw: unknown): ParagraphStyle[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 100).filter((s: any) => s && typeof s.id === "string").map((s: any) => ({
    id: str(s.id, uid("pstyle"), 100), name: str(s.name, "Estilo", 100), fontFamily: str(s.fontFamily, "Inter, system-ui, sans-serif"), fontSize: num(s.fontSize, 16, 4, 400),
    bold: !!s.bold, italic: !!s.italic, underline: !!s.underline, color: color(s.color, "#111111"), align: (["left", "center", "right"].includes(s.align) ? s.align : "left") as "left", lineHeight: num(s.lineHeight, 1.4, 0.5, 4), letterSpacing: num(s.letterSpacing, 0, -20, 100),
  }));
}
function normalizeTables(raw: unknown, ids: Set<string>): TableSpec[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 100).filter((t: any) => t && typeof t.id === "string" && ids.has(t.artboardId) && Array.isArray(t.cells) && Array.isArray(t.colW)).map((t: any) => {
    const colW = (t.colW as unknown[]).slice(0, 12).map((w) => num(w, 100, 20, 2000));
    const cells = (t.cells as unknown[]).slice(0, 60).map((r) => (Array.isArray(r) ? r : []).slice(0, colW.length).map((c) => str(c, "", 2000)));
    return { id: str(t.id, uid("table"), 100), name: str(t.name, "Tabla", 100), artboardId: t.artboardId, x: num(t.x, 0, -1e6, 1e6), y: num(t.y, 0, -1e6, 1e6), colW, rowH: num(t.rowH, 40, 16, 400), cells,
      header: !!t.header, zebra: !!t.zebra, ...(cleanMerges(t.merges, cells.length, colW.length).length ? { merges: cleanMerges(t.merges, cells.length, colW.length) } : {}), fontFamily: str(t.fontFamily, "Inter, system-ui, sans-serif"), fontSize: num(t.fontSize, 15, 4, 200),
      headerFill: color(t.headerFill, "#6d5efc"), headerColor: color(t.headerColor, "#ffffff"), bodyColor: color(t.bodyColor, "#111111"), line: color(t.line, "#333333"), zebraFill: color(t.zebraFill, "#f4f4f4") };
  }).filter((t: TableSpec) => t.colW.length > 0 && t.cells.length > 0);
}

// ---------- Mesas y capas ----------

export const artboardRight = (doc: StudioDocument) => Math.max(doc.width, ...doc.artboards.map((a) => a.x + a.width));
const GAP = 120;

/** Capas propias de una mesa (las que cruzan entre láminas no son de ninguna). */
export function layersInArtboard(doc: StudioDocument, ab: Pick<Artboard, "x" | "y" | "width" | "height">): Layer[] {
  const crossing = spanIds(doc);
  return doc.layers.filter((l) => {
    if (crossing.has(l.id)) return false;
    const b = approxBox(l); const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    return cx >= ab.x && cx <= ab.x + ab.width && cy >= ab.y && cy <= ab.y + ab.height;
  });
}

/** Copia capas con ids nuevos (conserva los grupos), desplazadas (dx, dy). */
export function cloneLayers(layers: Layer[], dx = 0, dy = 0): Layer[] {
  const groups = new Map<string, string>();
  const ids = new Map(layers.map((l) => [l.id, uid("layer")]));
  return layers.map((l) => {
    const copy = { ...l, id: ids.get(l.id)!, x: l.x + dx, y: l.y + dy } as Layer;
    // El texto enlazado sigue dentro de la copia; un enlace hacia fuera se corta.
    if (copy.kind === "text" && copy.nextFrame) copy.nextFrame = ids.get(copy.nextFrame);
    if (l.groupId) { if (!groups.has(l.groupId)) groups.set(l.groupId, uid("group")); copy.groupId = groups.get(l.groupId)!; }
    return copy;
  });
}

const sameSize = (a: { width: number; height: number }, b: { width: number; height: number }) => a.width === b.width && a.height === b.height;

/** Agrega una mesa con una plantilla. Un proyecto vacío (una mesa sin capas) reutiliza esa mesa en lugar de dejarla sobrando. */
export function addTemplateArtboard(doc: StudioDocument, o: { formatId: string; templateId: string; texts?: Record<string, string>; name?: string; at?: { x: number; y: number }; size?: { width: number; height: number } }): { doc: StudioDocument; artboard: Artboard; layers: Layer[] } {
  const base = formatById(o.formatId); const f = base && o.size ? { ...base, ...o.size } : base; const tpl = templateById(o.templateId);
  if (!f || !tpl) throw new Error("Formato o plantilla desconocidos");
  return addFormatArtboard(doc, f, { ...o, build: (box) => buildTemplate(o.templateId, f.width, f.height, { kit: brandOf(doc), texts: o.texts, safe: safeRect(f), ox: box.x, oy: box.y }),
    name: o.name ?? `${platformLabel(f.platform)} · ${tpl.name}` });
}

function addFormatArtboard(doc: StudioDocument, f: SocialFormat, o: { name?: string; at?: { x: number; y: number }; build: (box: Box) => Layer[] }) {
  const empty = doc.layers.length === 0 && doc.artboards.length === 1 && !o.at;
  let artboard: Artboard; let next: StudioDocument = doc;
  if (empty) {
    artboard = { ...doc.artboards[0], name: o.name ?? f.name, x: 0, y: 0, width: f.width, height: f.height };
    next = { ...doc, width: f.width, height: f.height, artboards: [artboard] };
  } else {
    const at = o.at ?? { x: artboardRight(doc) + GAP, y: 0 };
    artboard = { id: uid("ab"), name: o.name ?? f.name, x: at.x, y: at.y, width: f.width, height: f.height };
    next = { ...doc, artboards: [...doc.artboards, artboard] };
  }
  const layers = o.build(artboard);
  return { doc: touch({ ...next, layers: [...next.layers, ...layers] }), artboard, layers };
}

/** Texto editable de una mesa: sus capas de texto en orden de lectura. */
export const textLayersIn = (doc: StudioDocument, abId: string) => {
  const ab = doc.artboards.find((a) => a.id === abId);
  return ab ? layersInArtboard(doc, ab).filter((l): l is Extract<Layer, { kind: "text" }> => l.kind === "text").sort((a, b) => a.y - b.y || a.x - b.x) : [];
};
export const setLayerText = (doc: StudioDocument, id: string, text: string) => updateLayer(doc, id, { text } as any);

export function duplicateArtboard(doc: StudioDocument, id: string, at?: { x: number; y: number }): { doc: StudioDocument; artboard: Artboard | null } {
  const src = doc.artboards.find((a) => a.id === id); if (!src) return { doc, artboard: null };
  const pos = at ?? { x: artboardRight(doc) + GAP, y: src.y };
  const artboard: Artboard = { ...src, id: uid("ab"), name: `${src.name} copia`, x: pos.x, y: pos.y };
  const copies = cloneLayers(layersInArtboard(doc, src), pos.x - src.x, pos.y - src.y);
  return { doc: touch({ ...doc, artboards: [...doc.artboards, artboard], layers: [...doc.layers, ...copies] }), artboard };
}

export function removeArtboardWithLayers(doc: StudioDocument, id: string): StudioDocument {
  const ab = doc.artboards.find((a) => a.id === id); if (!ab || doc.artboards.length <= 1) return doc;
  const drop = new Set(layersInArtboard(doc, ab).map((l) => l.id));
  const car = carouselOfSlide(doc, id);
  // lo que cruzaba más allá de la lámina quitada se corre con las que vienen detrás
  const base = car ? shiftSpan(doc, car.id, ab.x + ab.width, -ab.width) : doc;
  const forget = (c: Carousel): Carousel => {
    const { [id]: _gone, ...alt } = c.alt ?? {};
    const out: Carousel = { ...c, slideIds: c.slideIds.filter((s) => s !== id) };
    if (c.alt) out.alt = alt;
    if (c.noMaster) out.noMaster = c.noMaster.filter((s) => s !== id);
    if (c.masterId === id) delete out.masterId;
    return out;
  };
  const gone = doc.content?.carousels.filter((c) => c.slideIds.every((s) => s === id)).flatMap((c) => c.span ?? []) ?? [];
  for (const l of gone) drop.add(l);
  const content = base.content && { ...base.content, carousels: base.content.carousels.map(forget).filter((c) => c.slideIds.length),
    icons: base.content.icons.filter((i) => i.artboardId !== id) };
  const next = touch({ ...base, artboards: base.artboards.filter((a) => a.id !== id), layers: base.layers.filter((l) => !drop.has(l.id)), ...(content ? { content } : {}) });
  return car ? layoutStrip(next, car.id, stripOrigin(doc, car)) : next;
}

// ---------- Redimensionar a varios formatos ----------

/** Escala una capa por `s` alrededor de su centro y la lleva a (ncx, ncy). */
function placeLayer(l: Layer, s: number, ncx: number, ncy: number): Layer {
  const b = approxBox(l); const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const mx = (x: number) => ncx + (x - cx) * s, my = (y: number) => ncy + (y - cy) * s;
  switch (l.kind) {
    case "text": { const w = b.width * s, h = b.height * s; return patchStyled(l, { fontSize: l.fontSize * s, x: ncx - w / 2, y: ncy - h / 2 }); }
    case "raster": return { ...l, x: mx(l.x), y: my(l.y), width: l.width * s, height: l.height * s };
    case "shape": return { ...l, x: mx(l.x), y: my(l.y), width: l.width * s, height: l.height * s, strokeWidth: l.strokeWidth * s, radius: l.radius * s };
    case "path": {
      const sc = (n: number) => n * s;
      return { ...l, x: mx(l.x), y: my(l.y), strokeWidth: l.strokeWidth * s, dash: l.dash.map(sc),
        subpaths: l.subpaths.map((p) => ({ ...p, nodes: p.nodes.map((n) => ({ x: sc(n.x), y: sc(n.y), inX: sc(n.inX), inY: sc(n.inY), outX: sc(n.outX), outY: sc(n.outY) })) })) };
    }
  }
}

/** ¿La capa cubre casi toda la mesa (fondo)? */
const isFullBleed = (b: Box, ab: Box) => b.width >= ab.width * 0.9 && b.height >= ab.height * 0.9;

/**
 * Rehace el diseño de una mesa en otro tamaño. Las posiciones se reparten en proporción entre las zonas seguras
 * de origen y destino y los tamaños se escalan con el factor menor: nada se encima y lo que estaba dentro de la
 * zona segura sigue dentro. Los fondos que ocupan toda la mesa la cubren.
 * Es un punto de partida: el resultado se afina a mano en Foto o Vector.
 */
export function resizeLayersTo(layers: Layer[], from: Box, to: Box, fromSafe: Box = from, toSafe: Box = to): Layer[] {
  const kx = toSafe.width / fromSafe.width, ky = toSafe.height / fromSafe.height, s = Math.min(kx, ky);
  return layers.map((l) => {
    const b = approxBox(l);
    if (isFullBleed(b, from)) {
      if (l.kind === "shape") return { ...l, x: to.x, y: to.y, width: to.width, height: to.height };
      const cover = Math.max(to.width / b.width, to.height / b.height);
      return placeLayer(l, cover, to.x + to.width / 2, to.y + to.height / 2);
    }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    return placeLayer(l, s, toSafe.x + (cx - fromSafe.x) * kx, toSafe.y + (cy - fromSafe.y) * ky);
  });
}

const safeBox = (ab: Box): Box => {
  const f = SOCIAL_FORMATS.find((x) => x.width === ab.width && x.height === ab.height);
  const r = f ? safeRect(f) : { x: ab.width * 0.06, y: ab.height * 0.06, width: ab.width * 0.88, height: ab.height * 0.88 };
  return { x: ab.x + r.x, y: ab.y + r.y, width: r.width, height: r.height };
};

export function resizeToFormats(doc: StudioDocument, srcId: string, formatIds: string[]): { doc: StudioDocument; created: Artboard[] } {
  const src = doc.artboards.find((a) => a.id === srcId);
  if (!src) return { doc, created: [] };
  const srcLayers = visibleLayers(doc, src);
  let x = artboardRight(doc) + GAP; const created: Artboard[] = []; let layers = doc.layers.slice(); const abs = doc.artboards.slice();
  for (const id of formatIds) {
    const f = formatById(id); if (!f) continue;
    // no repetir el mismo tamaño que ya tiene la mesa de origen
    if (sameSize(f, src)) continue;
    const ab: Artboard = { id: uid("ab"), name: `${src.name} · ${platformLabel(f.platform)} ${f.name}`, x, y: src.y, width: f.width, height: f.height };
    abs.push(ab); created.push(ab); x += f.width + GAP;
    layers = layers.concat(cloneLayers(resizeLayersTo(srcLayers, src, ab, safeBox(src), safeBox(ab))));
  }
  return { doc: created.length ? touch({ ...doc, artboards: abs, layers }) : doc, created };
}

// ---------- Carruseles ----------

export interface CarouselSlideText { title?: string; subtitle?: string; cta?: string }
export function createCarousel(doc: StudioDocument, o: { formatId?: string; slides: number; name?: string; slideTexts?: CarouselSlideText[]; size?: { width: number; height: number } }): { doc: StudioDocument; carousel: Carousel } {
  const f = formatById(o.formatId ?? "ig-carousel")!; const n = Math.max(2, Math.min(20, Math.round(o.slides)));
  let d = doc; const ids: string[] = []; let prev: Artboard | null = null;
  for (let i = 0; i < n; i++) {
    const tpl = i === 0 ? "car-portada" : i === n - 1 ? "car-cierre" : "car-contenido";
    const t = o.slideTexts?.[i] ?? {};
    const r = addTemplateArtboard(d, { formatId: f.id, size: o.size, templateId: tpl, name: `${o.name ?? "Carrusel"} · ${i + 1}`,
      texts: { counter: `${i + 1}/${n}`, ...(tpl === "car-contenido" ? { title: `Paso ${i}` } : {}), ...(t as Record<string, string>) },
      ...(prev ? { at: { x: prev.x + prev.width + 40, y: prev.y } } : {}) });
    d = r.doc; ids.push(r.artboard.id); prev = r.artboard;
  }
  const carousel: Carousel = { id: uid("car"), name: o.name ?? "Carrusel", formatId: f.id, slideIds: ids };
  return { doc: layoutStrip(withContent(d, (c) => ({ ...c, carousels: [...c.carousels, carousel] })), carousel.id), carousel };
}

/** Escribe "n/N" en las capas llamadas «Indicador» de cada diapositiva. */
export function renumberCarousel(doc: StudioDocument, carouselId: string): StudioDocument {
  const car = contentOf(doc).carousels.find((c) => c.id === carouselId); if (!car) return doc;
  let d = doc;
  car.slideIds.forEach((id, i) => {
    for (const l of textLayersIn(d, id)) if (l.name === "Indicador") d = setLayerText(d, l.id, `${i + 1}/${car.slideIds.length}`);
  });
  return d;
}

export function addCarouselSlide(doc: StudioDocument, carouselId: string, afterSlideId?: string): StudioDocument {
  const car = contentOf(doc).carousels.find((c) => c.id === carouselId); if (!car || car.slideIds.length >= MAX_SLIDES) return doc;
  const srcId = afterSlideId ?? car.slideIds[car.slideIds.length - 1];
  const src = doc.artboards.find((a) => a.id === srcId); if (!src) return doc;
  const { doc: d, artboard } = duplicateArtboard(shiftSpan(doc, carouselId, src.x + src.width, src.width), srcId, { x: artboardRight(doc) + 40, y: src.y });
  if (!artboard) return doc;
  const idx = car.slideIds.indexOf(srcId);
  const slideIds = car.slideIds.slice(); slideIds.splice(idx + 1, 0, artboard.id);
  const next = withContent(d, (c) => ({ ...c, carousels: c.carousels.map((x) => (x.id === carouselId
    ? { ...x, slideIds, ...(x.noMaster?.includes(srcId) ? { noMaster: [...x.noMaster, artboard.id] } : {}) } : x)) }));
  return renumberCarousel(layoutStrip(next, carouselId), carouselId);
}
export function moveCarouselSlide(doc: StudioDocument, carouselId: string, from: number, to: number): StudioDocument {
  const car = contentOf(doc).carousels.find((c) => c.id === carouselId); if (!car) return doc;
  if (from < 0 || from >= car.slideIds.length) return doc;
  const t = Math.max(0, Math.min(car.slideIds.length - 1, to)); if (t === from) return doc;
  const slideIds = car.slideIds.slice(); const [id] = slideIds.splice(from, 1); slideIds.splice(t, 0, id);
  return renumberCarousel(layoutStrip(withContent(doc, (c) => ({ ...c, carousels: c.carousels.map((x) => (x.id === carouselId ? { ...x, slideIds } : x)) })), carouselId), carouselId);
}
export function removeCarouselSlide(doc: StudioDocument, carouselId: string, slideId: string): StudioDocument {
  const car = contentOf(doc).carousels.find((c) => c.id === carouselId); if (!car || car.slideIds.length <= 1) return doc;
  return renumberCarousel(removeArtboardWithLayers(doc, slideId), carouselId);
}
export function removeCarousel(doc: StudioDocument, carouselId: string): StudioDocument {
  return withContent(doc, (c) => ({ ...c, carousels: c.carousels.filter((x) => x.id !== carouselId) }));
}

// ---------- Exportación por lotes ----------

export interface ExportItem { artboardId: string; path: string; width: number; height: number }
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "mesa";

/** Nombres de archivo únicos y ordenados para un lote: `{formato}/{nombre}-{ancho}x{alto}[@escala].{ext}`. */
export function planBatchExport(doc: StudioDocument, artboardIds: string[], o: { scale?: number; ext?: "png" | "jpg" } = {}): ExportItem[] {
  const scale = o.scale ?? 1, ext = o.ext ?? "png"; const used = new Map<string, number>(); const out: ExportItem[] = [];
  for (const id of artboardIds) {
    const ab = doc.artboards.find((a) => a.id === id); if (!ab) continue;
    const w = Math.round(ab.width * scale), h = Math.round(ab.height * scale);
    const f = SOCIAL_BY_SIZE(ab); const dir = f ? slug(platformLabel(f.platform)) : "otros";
    const base = `${dir}/${slug(ab.name)}-${w}x${h}${scale !== 1 ? `@${scale}x` : ""}`;
    const n = (used.get(base) ?? 0) + 1; used.set(base, n);
    out.push({ artboardId: id, width: w, height: h, path: `${base}${n > 1 ? `-${n}` : ""}.${ext}` });
  }
  return out;
}
const SOCIAL_BY_SIZE = (ab: { width: number; height: number }) => SOCIAL_FORMATS.find((f) => f.width === ab.width && f.height === ab.height);
