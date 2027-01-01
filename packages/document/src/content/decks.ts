import { rgbToCmyk } from "../cmyk";
import { newRasterLayer, newShapeLayer, newTextLayer } from "../document";
import { uid } from "../ids";
import type { Artboard, Layer, StudioDocument } from "../types";
import { BRAND_ROLES, brandOf, brandRoles, contrastRatio, textOn, type BrandColor, type BrandKit, type BrandLogo } from "./brand";
import { artboardRight, cloneLayers, contentOf, layersInArtboard, removeArtboardWithLayers } from "./social";
import { estimateTextWidth } from "./text";

/**
 * Presentaciones y manual de marca (ADR 0103): cada lámina es una mesa de 1920×1080 con capas comunes, así que todo se
 * edita con las herramientas de siempre. El proyecto solo guarda qué mesas forman cada presentación y en qué orden.
 */

export type DeckKind = "presentacion" | "manual";
export interface Deck { id: string; name: string; kind: DeckKind; slides: string[] }
export const SLIDE_SIZE = { width: 1920, height: 1080 };
export const MAX_DECKS = 20;
export const MAX_DECK_SLIDES = 100;

export type SlideLayout = "portada" | "seccion" | "contenido" | "columnas" | "imagen" | "cierre";
export const SLIDE_LAYOUTS: { id: SlideLayout; label: string }[] = [
  { id: "portada", label: "Portada" }, { id: "seccion", label: "Sección" }, { id: "contenido", label: "Título y texto" },
  { id: "columnas", label: "Dos columnas" }, { id: "imagen", label: "Imagen y texto" }, { id: "cierre", label: "Cierre" },
];
/** Nombre de la capa que marca dónde va la imagen en la disposición «Imagen y texto». */
export const IMAGE_SLOT = "Hueco de imagen";

export const decksOf = (doc: Pick<StudioDocument, "content">): Deck[] => contentOf(doc).decks ?? [];
export const deckById = (doc: Pick<StudioDocument, "content">, id: string | null | undefined): Deck | undefined => decksOf(doc).find((d) => d.id === id);
/** Ids de todas las mesas que son láminas: no son páginas del documento ni publicaciones. */
export const deckSlideIds = (doc: Pick<StudioDocument, "content">): Set<string> => new Set(decksOf(doc).flatMap((d) => d.slides));
export function deckSlides(doc: StudioDocument, deck: Deck): Artboard[] {
  const byId = new Map(doc.artboards.map((a) => [a.id, a]));
  return deck.slides.map((id) => byId.get(id)).filter((a): a is Artboard => !!a);
}
/** Una página de PDF por lámina, en orden. */
export function deckPages(doc: StudioDocument, deckId: string): { artboardId: string; doc: StudioDocument }[] {
  const deck = deckById(doc, deckId);
  return deck ? deckSlides(doc, deck).map((a) => ({ artboardId: a.id, doc })) : [];
}

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
function withDecks(doc: StudioDocument, fn: (d: Deck[]) => Deck[]): StudioDocument {
  const c = contentOf(doc);
  return touch({ ...doc, content: { ...c, decks: fn(c.decks ?? []) } });
}

export function addDeck(doc: StudioDocument, o: { id?: string; name?: string; kind?: DeckKind } = {}): { doc: StudioDocument; deck: Deck } {
  const kind = o.kind ?? "presentacion";
  const deck: Deck = { id: o.id ?? uid("deck"), name: (o.name ?? (kind === "manual" ? "Manual de marca" : "Presentación")).slice(0, 100), kind, slides: [] };
  if (decksOf(doc).length >= MAX_DECKS || deckById(doc, deck.id)) return { doc, deck: deckById(doc, deck.id) ?? deck };
  return { doc: withDecks(doc, (list) => [...list, deck]), deck };
}
export const renameDeck = (doc: StudioDocument, id: string, name: string) =>
  withDecks(doc, (list) => list.map((d) => (d.id === id ? { ...d, name: name.slice(0, 100) || d.name } : d)));

export function removeDeck(doc: StudioDocument, id: string): StudioDocument {
  const deck = deckById(doc, id); if (!deck) return doc;
  let next = deck.slides.reduce((d, slide) => removeSlideBoard(d, slide), doc);
  next = withDecks(next, (list) => list.filter((d) => d.id !== id));
  return next;
}

/** El proyecto no puede quedarse sin mesas: la última se vacía en lugar de quitarse. */
function removeSlideBoard(doc: StudioDocument, artboardId: string): StudioDocument {
  const ab = doc.artboards.find((a) => a.id === artboardId); if (!ab) return doc;
  if (doc.artboards.length > 1) return removeArtboardWithLayers(doc, artboardId);
  const own = new Set(layersInArtboard(doc, ab).map((l) => l.id));
  return { ...doc, layers: doc.layers.filter((l) => !own.has(l.id)) };
}

// ---------- Construcción de láminas ----------

/** Lienzo de trabajo de una lámina: todo en coordenadas de la lámina, con ids reproducibles a partir del suyo. */
export class Sheet {
  layers: Layer[] = [];
  private n = 0;
  constructor(readonly ab: Artboard) {}
  private push<T extends Layer>(l: T): T { l.id = `${this.ab.id}-${++this.n}`; this.layers.push(l); return l; }
  rect(x: number, y: number, width: number, height: number, fill: string | null, p: Partial<Extract<Layer, { kind: "shape" }>> = {}) {
    return this.push(newShapeLayer({ x: this.ab.x + x, y: this.ab.y + y, width, height, fill, name: "Forma", ...p }));
  }
  /** Devuelve la altura que ocupa, para apilar lo siguiente. */
  text(value: string, x: number, y: number, boxWidth: number, p: Partial<Extract<Layer, { kind: "text" }>> = {}): number {
    const size = p.fontSize ?? 32;
    this.push(newTextLayer({ x: this.ab.x + x, y: this.ab.y + y, text: value, boxWidth, lineHeight: 1.25, name: value.slice(0, 40) || "Texto", ...p, fontSize: size }));
    const lines = value.split("\n").reduce((n, t) => n + Math.max(1, Math.ceil(estimateTextWidth(t, size, p.bold) / boxWidth)), 0);
    return lines * size * (p.lineHeight ?? 1.25);
  }
  /** Imagen del proyecto contenida y centrada en la caja, sin deformarla (salvo que se pida para mostrar un mal uso). */
  image(doc: StudioDocument, assetId: string, x: number, y: number, w: number, h: number, p: { stretch?: number; rotation?: number; opacity?: number; name?: string } = {}) {
    const a = doc.assets[assetId]; if (!a) return;
    const k = Math.min(w / a.width, h / a.height);
    const width = a.width * k * (p.stretch ?? 1), height = a.height * k;
    const l = newRasterLayer(doc, p.name ?? "Logotipo", assetId, { width: Math.round(width), height: Math.round(height) });
    this.push({ ...l, x: Math.round(this.ab.x + x + (w - width) / 2), y: Math.round(this.ab.y + y + (h - height) / 2), ...(p.rotation ? { rotation: p.rotation } : {}), ...(p.opacity !== undefined ? { opacity: p.opacity } : {}) });
  }
}

const W = SLIDE_SIZE.width, H = SLIDE_SIZE.height, M = 140;

interface Look { kit: BrandKit; role: ReturnType<typeof brandRoles>; bg: string; ink: string }
const lookOf = (doc: StudioDocument): Look => {
  const kit = brandOf(doc); const role = brandRoles(kit);
  return { kit, role, bg: role.light, ink: contrastRatio(role.light, role.dark) >= 4.5 ? role.dark : textOn(role.light) };
};
const background = (s: Sheet, color: string) => s.rect(0, 0, W, H, color, { name: "Fondo" });

/** Logotipo que mejor sirve: la variante pedida o, si no, la primera. */
const logoOf = (kit: BrandKit, variant = "principal"): BrandLogo | undefined => kit.logos.find((l) => l.variant === variant) ?? kit.logos[0];
/** El logotipo, o el nombre de la marca escrito si todavía no hay ninguno. */
export function mark(s: Sheet, doc: StudioDocument, look: Look, x: number, y: number, w: number, h: number, color: string, logo = logoOf(look.kit)) {
  if (logo && doc.assets[logo.assetId]) return s.image(doc, logo.assetId, x, y, w, h, { name: logo.name });
  const size = Math.round(Math.max(20, Math.min(h * 0.5, (w / Math.max(1, estimateTextWidth(look.kit.name, 100, true))) * 90)));
  s.text(look.kit.name, x, y + (h - size * 1.25) / 2, w, { fontSize: size, bold: true, align: "center", color, fontFamily: look.kit.fonts.heading });
}

function heading(s: Sheet, look: Look, title: string, kicker?: string) {
  if (kicker) s.text(kicker.toUpperCase(), M, 90, W - 2 * M, { fontSize: 24, bold: true, color: look.role.primary, fontFamily: look.kit.fonts.body, letterSpacing: 3 });
  s.text(title, M, 130, W - 2 * M, { fontSize: 72, bold: true, color: look.ink, fontFamily: look.kit.fonts.heading, lineHeight: 1.1 });
}

export interface SlideText { title?: string; body?: string }

function layout(s: Sheet, doc: StudioDocument, id: SlideLayout, t: SlideText) {
  const look = lookOf(doc); const { kit, role, bg, ink } = look;
  const head = { color: ink, fontFamily: kit.fonts.heading, bold: true }, body = { color: ink, fontFamily: kit.fonts.body, fontSize: 36, lineHeight: 1.45 };
  switch (id) {
    case "portada":
    case "cierre": {
      const on = textOn(role.primary);
      background(s, role.primary);
      s.rect(M, 640, 160, 10, role.accent, { name: "Filete" });
      s.text(t.title ?? (id === "portada" ? "Título de la presentación" : "Gracias"), M, 690, W - 2 * M, { ...head, color: on, fontSize: 96, lineHeight: 1.05 });
      s.text(t.body ?? (id === "portada" ? kit.name : "¿Preguntas?"), M, 900, W - 2 * M, { ...body, color: on });
      s.rect(M, 140, 420, 260, bg, { radius: 24, name: "Fondo del logotipo" });
      mark(s, doc, look, M + 40, 170, 340, 200, ink);
      break;
    }
    case "seccion":
      background(s, role.dark);
      s.rect(M, 470, 160, 10, role.accent, { name: "Filete" });
      s.text(t.title ?? "Nueva sección", M, 520, W - 2 * M, { ...head, color: textOn(role.dark), fontSize: 96 });
      if (t.body) s.text(t.body, M, 700, W - 2 * M, { ...body, color: textOn(role.dark) });
      break;
    case "contenido":
      background(s, bg); heading(s, look, t.title ?? "Título");
      s.text(t.body ?? "Escribe aquí la idea principal.\n\n• Primer punto\n• Segundo punto\n• Tercer punto", M, 330, W - 2 * M, body);
      break;
    case "columnas": {
      background(s, bg); heading(s, look, t.title ?? "Título");
      const [a, ...rest] = (t.body ?? "Primera columna\n\n---\n\nSegunda columna").split(/\n\s*---\s*\n/);
      const col = (W - 2 * M - 80) / 2;
      s.text(a.trim(), M, 330, col, body);
      s.text(rest.join("\n").trim() || " ", M + col + 80, 330, col, body);
      break;
    }
    case "imagen":
      background(s, bg); heading(s, look, t.title ?? "Título");
      s.text(t.body ?? "Explica lo que muestra la imagen.", M, 330, 700, body);
      s.rect(920, 300, W - 920 - M, 660, role.secondary, { radius: 24, opacity: 0.18, name: IMAGE_SLOT });
      break;
  }
}

/** Mesa nueva a la derecha de todo. */
const newSlideBoard = (doc: StudioDocument, id: string, name: string): Artboard => ({ id, name, x: artboardRight(doc) + 120, y: 0, ...SLIDE_SIZE });

export function insertSlide(doc: StudioDocument, deckId: string, slideId: string, name: string, build: (s: Sheet) => void, index?: number): StudioDocument {
  const deck = deckById(doc, deckId); if (!deck || deck.slides.length >= MAX_DECK_SLIDES || doc.artboards.some((a) => a.id === slideId)) return doc;
  const ab = newSlideBoard(doc, slideId, name); const sheet = new Sheet(ab); build(sheet);
  // Un elemento que la persona sacó de su lámina sobrevive a volver a generarla: su id no se repite.
  const taken = new Set(doc.layers.map((l) => l.id));
  for (const l of sheet.layers) while (taken.has(l.id)) l.id = `${l.id}-b`;
  const next: StudioDocument = { ...doc, artboards: [...doc.artboards, ab], layers: [...doc.layers, ...sheet.layers] };
  return withDecks(next, (list) => list.map((d) => {
    if (d.id !== deckId) return d;
    const slides = [...d.slides]; slides.splice(Math.max(0, Math.min(slides.length, index ?? slides.length)), 0, slideId);
    return { ...d, slides };
  }));
}

export function addSlide(doc: StudioDocument, deckId: string, layoutId: SlideLayout, o: SlideText & { id?: string; index?: number } = {}): { doc: StudioDocument; slideId: string } {
  const slideId = o.id ?? uid("slide");
  const name = (o.title ?? SLIDE_LAYOUTS.find((l) => l.id === layoutId)!.label).slice(0, 80);
  return { doc: insertSlide(doc, deckId, slideId, name, (s) => layout(s, doc, layoutId, o), o.index), slideId };
}

export function duplicateSlide(doc: StudioDocument, deckId: string, slideId: string): { doc: StudioDocument; slideId: string } {
  const deck = deckById(doc, deckId); const src = doc.artboards.find((a) => a.id === slideId);
  const id = uid("slide");
  if (!deck || !src || !deck.slides.includes(slideId) || deck.slides.length >= MAX_DECK_SLIDES) return { doc, slideId };
  const ab = newSlideBoard(doc, id, `${src.name} (copia)`.slice(0, 80));
  const copies = cloneLayers(layersInArtboard(doc, src), ab.x - src.x, ab.y - src.y);
  const next: StudioDocument = { ...doc, artboards: [...doc.artboards, ab], layers: [...doc.layers, ...copies] };
  return { doc: withDecks(next, (list) => list.map((d) => (d.id === deckId ? { ...d, slides: d.slides.flatMap((s) => (s === slideId ? [s, id] : [s])) } : d))), slideId: id };
}

export function removeSlide(doc: StudioDocument, deckId: string, slideId: string): StudioDocument {
  if (!deckById(doc, deckId)?.slides.includes(slideId)) return doc;
  return withDecks(removeSlideBoard(doc, slideId), (list) => list.map((d) => (d.id === deckId ? { ...d, slides: d.slides.filter((s) => s !== slideId) } : d)));
}

export function moveSlide(doc: StudioDocument, deckId: string, slideId: string, to: number): StudioDocument {
  const deck = deckById(doc, deckId); const from = deck?.slides.indexOf(slideId) ?? -1;
  if (!deck || from < 0) return doc;
  const slides = [...deck.slides]; slides.splice(from, 1); slides.splice(Math.max(0, Math.min(slides.length, to)), 0, slideId);
  return withDecks(doc, (list) => list.map((d) => (d.id === deckId ? { ...d, slides } : d)));
}

// ---------- Manual de marca ----------

const hexRgb = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255] as const; };
export function colorCodes(hex: string): { hex: string; rgb: string; cmyk: string } {
  const [r, g, b] = hexRgb(hex); const k = rgbToCmyk(r, g, b); const p = (v: number) => Math.round(v * 100);
  return { hex: hex.toUpperCase(), rgb: `${r} · ${g} · ${b}`, cmyk: `${p(k.c)} · ${p(k.m)} · ${p(k.y)} · ${p(k.k)}` };
}
const fontName = (stack: string) => stack.split(",")[0].replace(/['"]/g, "").replace(/ Variable$/, "").trim();
const roleName = (c: BrandColor) => BRAND_ROLES.find((r) => r.id === c.role)?.label;

/** Parejas de colores de la marca ordenadas por contraste, con su veredicto (WCAG 2.1). */
export function contrastPairs(colors: BrandColor[]): { bg: BrandColor; fg: BrandColor; ratio: number; verdict: string }[] {
  const pairs = colors.flatMap((bg, i) => colors.slice(i + 1).map((fg) => ({ bg, fg, ratio: contrastRatio(bg.value, fg.value) })));
  return pairs.sort((a, b) => b.ratio - a.ratio).map((p) => ({ ...p, verdict: p.ratio >= 4.5 ? "Sirve para cualquier texto" : p.ratio >= 3 ? "Solo títulos grandes" : "No usar para texto" }));
}

type Page = { name: string; build: (s: Sheet) => void };
const chunk = <T,>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

function manualPages(doc: StudioDocument): Page[] {
  const look = lookOf(doc); const { kit, role, bg, ink } = look;
  const logo = logoOf(kit);
  const h = { color: ink, fontFamily: kit.fonts.heading, bold: true }, b = { color: ink, fontFamily: kit.fonts.body, fontSize: 30, lineHeight: 1.45 };
  const small = { ...b, fontSize: 24 };
  const page = (name: string, kicker: string, title: string, rest: (s: Sheet) => void): Page => ({ name, build: (s) => { background(s, bg); heading(s, look, title, kicker); rest(s); } });
  const panel = (s: Sheet, x: number, y: number, w: number, ht: number, fill: string) => s.rect(x, y, w, ht, fill, { radius: 24, name: "Panel", stroke: fill.toLowerCase() === bg.toLowerCase() ? ink : null, strokeWidth: fill.toLowerCase() === bg.toLowerCase() ? 2 : 0 });
  const onColor = (s: Sheet, x: number, y: number, w: number, ht: number, fill: string, variant?: string) => {
    panel(s, x, y, w, ht, fill);
    mark(s, doc, look, x + w * 0.15, y + ht * 0.2, w * 0.7, ht * 0.6, textOn(fill), logoOf(kit, variant));
  };

  const sections = ["Logotipo", "Usos del logotipo", "Color", "Tipografía", "Aplicaciones"];
  const pages: Page[] = [
    { name: "Portada", build: (s) => layout(s, doc, "portada", { title: "Manual de marca", body: kit.name }) },
    page("Contenido", kit.name, "Contenido", (s) => {
      sections.forEach((t, i) => {
        const y = 330 + i * 120;
        s.text(`0${i + 1}`, M, y, 140, { ...h, fontSize: 48, color: role.primary });
        s.text(t, M + 180, y, 1200, { ...h, fontSize: 48 });
        s.rect(M, y + 85, W - 2 * M, 2, ink, { opacity: 0.2, name: "Filete" });
      });
    }),
  ];

  // Logotipo y sus versiones.
  if (kit.logos.length === 0) {
    pages.push(page("Logotipo", "01 · Logotipo", "Nuestro logotipo", (s) => {
      onColor(s, M, 320, W - 2 * M, 520, role.light);
      s.text("Todavía no hay un archivo de logotipo en el kit de marca. Súbelo y vuelve a generar el manual.", M, 880, W - 2 * M, small);
    }));
  } else {
    chunk(kit.logos, 3).forEach((group, n) => pages.push(page(n ? `Logotipo ${n + 1}` : "Logotipo", "01 · Logotipo", "Nuestro logotipo y sus versiones", (s) => {
      const w = (W - 2 * M - 60 * (group.length - 1)) / group.length;
      group.forEach((l, i) => {
        const x = M + i * (w + 60);
        onColor(s, x, 320, w, 520, "#ffffff");
        s.layers.pop();
        s.image(doc, l.assetId, x + w * 0.12, 420, w * 0.76, 320, { name: l.name });
        s.text(l.name, x, 870, w, { ...h, fontSize: 32 });
        s.text(l.variant === "principal" ? "Versión principal: úsala siempre que se pueda." : l.variant === "monocromo" ? "Una sola tinta: para fondos o impresiones que no admiten color." : "Para espacios pequeños y cuadrados: perfiles e íconos.", x, 920, w, small);
      });
    })));
  }

  pages.push(page("Área y tamaño", "02 · Usos del logotipo", "Aire alrededor y tamaño mínimo", (s) => {
    panel(s, M, 320, 900, 620, "#ffffff");
    s.rect(M + 130, 420, 640, 420, role.accent, { opacity: 0.18, name: "Área de protección" });
    s.rect(M + 230, 520, 440, 220, "#ffffff", { name: "Área del logotipo" });
    mark(s, doc, look, M + 230, 520, 440, 220, "#16141c");
    s.text("Área de protección", 1140, 340, 640, { ...h, fontSize: 36 });
    s.text("Deja libre alrededor del logotipo un margen igual a la mitad de su alto. Ningún texto, borde ni imagen entra en esa zona.", 1140, 400, 640, b);
    s.text("Tamaño mínimo", 1140, 640, 640, { ...h, fontSize: 36 });
    s.text("En pantalla: 24 px de alto.\nEn impresión: 10 mm de alto.\nMás pequeño deja de leerse: usa la versión de ícono.", 1140, 700, 640, b);
  }));
  pages.push(page("Sobre fondos", "02 · Usos del logotipo", "Sobre los colores de la marca", (s) => {
    const w = (W - 2 * M - 80) / 3;
    [role.light, role.primary, role.dark].forEach((fill, i) => {
      onColor(s, M + i * (w + 40), 320, w, 500, fill, i === 0 ? "principal" : "monocromo");
    });
    s.text("Elige el fondo con más contraste. Sobre colores intensos u oscuros usa la versión monocromo; si no la hay, pon el logotipo sobre una caja clara.", M, 870, W - 2 * M, b);
  }));
  pages.push(page("Usos incorrectos", "02 · Usos del logotipo", "Lo que no se hace", (s) => {
    const w = (W - 2 * M - 120) / 4;
    const bad: [string, { stretch?: number; rotation?: number; opacity?: number }][] = [["No lo estires", { stretch: 1.7 }], ["No lo gires", { rotation: 22 }], ["No lo desvanezcas", { opacity: 0.25 }], ["No lo pongas sobre fondos que compitan", {}]];
    bad.forEach(([label, p], i) => {
      const x = M + i * (w + 40);
      panel(s, x, 340, w, 420, i === 3 ? role.secondary : "#ffffff");
      if (logo && doc.assets[logo.assetId]) s.image(doc, logo.assetId, x + w * 0.22, 450, w * 0.56, 200, { ...p, name: label });
      else s.text(kit.name, x + 20, 510, w - 40, { ...h, fontSize: 44, align: "center", color: "#16141c", ...(p.rotation ? { rotation: p.rotation } : {}), ...(p.stretch ? { scaleX: p.stretch } : {}), ...(p.opacity !== undefined ? { opacity: p.opacity } : {}) });
      s.rect(x + 30, 790, 56, 8, "#c62828", { name: "Marca de error" });
      s.text(label, x, 820, w, { ...b, fontSize: 28 });
    });
  }));

  chunk(kit.colors, 5).forEach((group, n, all) => pages.push(page(all.length > 1 ? `Colores ${n + 1}` : "Colores", "03 · Color", "Paleta de la marca", (s) => {
    const w = (W - 2 * M - 40 * 4) / 5;
    group.forEach((c, i) => {
      const x = M + i * (w + 40), codes = colorCodes(c.value);
      s.rect(x, 320, w, 380, c.value, { radius: 20, name: c.name, stroke: ink, strokeWidth: 1 });
      s.text(c.name, x, 730, w, { ...h, fontSize: 32 });
      if (roleName(c)) s.text(roleName(c)!, x, 776, w, { ...small, fontSize: 20, color: role.primary });
      s.text(`HEX ${codes.hex}\nRGB ${codes.rgb}\nCMYK ${codes.cmyk}`, x, 820, w, { ...small, fontSize: 22 });
    });
    s.text("Los valores CMYK son una conversión aproximada: confirma el color con una prueba de tu imprenta.", M, 970, W - 2 * M, { ...small, fontSize: 18 });
  })));
  const pairs = contrastPairs(kit.colors).slice(0, 8);
  if (pairs.length) pages.push(page("Combinaciones", "03 · Color", "Combinaciones y legibilidad", (s) => {
    const w = (W - 2 * M - 40 * 3) / 4;
    pairs.forEach((p, i) => {
      const x = M + (i % 4) * (w + 40), y = 320 + Math.floor(i / 4) * 340;
      s.rect(x, y, w, 220, p.bg.value, { radius: 20, name: `${p.fg.name} sobre ${p.bg.name}`, stroke: ink, strokeWidth: 1 });
      s.text("Aa", x, y + 40, w, { ...h, fontSize: 96, color: p.fg.value, align: "center" });
      s.text(`${p.fg.name} sobre ${p.bg.name}\n${p.ratio.toFixed(1)}:1 · ${p.verdict}`, x, y + 235, w, { ...small, fontSize: 20 });
    });
  }));

  pages.push(page("Tipografía", "04 · Tipografía", "Nuestras tipografías", (s) => {
    ([["Títulos", kit.fonts.heading, true], ["Texto", kit.fonts.body, false]] as const).forEach(([label, font, bold], i) => {
      const x = M + i * 840;
      s.text(label, x, 320, 760, { ...small, color: role.primary, bold: true });
      s.text("Aa", x, 370, 760, { fontFamily: font, fontSize: 220, bold, color: ink, lineHeight: 1.1 });
      s.text(fontName(font), x, 660, 760, { ...h, fontFamily: font, fontSize: 48 });
      s.text("ABCDEFGHIJKLMNÑOPQRSTUVWXYZ\nabcdefghijklmnñopqrstuvwxyz\n0123456789 ¿?¡! áéíóú", x, 750, 760, { fontFamily: font, fontSize: 28, color: ink, bold });
    });
  }));
  pages.push(page("Jerarquía", "04 · Tipografía", "Jerarquía de textos", (s) => {
    const rows: [string, string, number, boolean][] = [["Título", kit.fonts.heading, 96, true], ["Subtítulo", kit.fonts.heading, 56, false], ["Texto", kit.fonts.body, 34, false], ["Nota al pie", kit.fonts.body, 24, false]];
    let y = 330;
    rows.forEach(([label, font, size, bold]) => {
      s.text(`${label} · ${size} px`, M, y + size * 0.3, 360, { ...small, fontSize: 22, color: role.primary });
      y += s.text(`${kit.name}: ${label.toLowerCase()}`, M + 400, y, W - 2 * M - 400, { fontFamily: font, fontSize: size, bold, color: ink }) + 50;
    });
  }));

  pages.push(page("Aplicaciones", "05 · Aplicaciones", "La marca en uso", (s) => {
    // Tarjeta de presentación.
    s.rect(M, 340, 660, 380, role.primary, { radius: 20, name: "Tarjeta, frente" });
    s.rect(M + 170, 450, 320, 160, role.light, { radius: 16, name: "Fondo del logotipo" });
    mark(s, doc, look, M + 190, 460, 280, 140, ink);
    s.text("Tarjeta de presentación", M, 750, 660, small);
    // Publicación cuadrada.
    s.rect(900, 340, 440, 440, role.dark, { radius: 20, name: "Publicación" });
    s.text("Un mensaje claro", 940, 420, 360, { ...h, fontSize: 56, color: textOn(role.dark) });
    s.rect(940, 650, 220, 70, role.accent, { radius: 35, name: "Botón" });
    s.text("Conoce más", 940, 668, 220, { fontFamily: kit.fonts.body, fontSize: 28, bold: true, align: "center", color: textOn(role.accent) });
    s.text("Redes sociales", 900, 810, 440, small);
    // Encabezado de documento.
    s.rect(1420, 340, 360, 510, "#ffffff", { radius: 8, name: "Hoja", stroke: ink, strokeWidth: 1 });
    s.rect(1420, 340, 360, 24, role.primary, { name: "Banda" });
    mark(s, doc, look, 1450, 390, 160, 80, "#16141c");
    for (let i = 0; i < 8; i++) s.rect(1460, 510 + i * 36, i % 4 === 3 ? 180 : 280, 10, "#c9c7cf", { radius: 5, name: "Renglón" });
    s.text("Papelería", 1420, 880, 360, small);
  }));
  pages.push({ name: "Cierre", build: (s) => layout(s, doc, "cierre", { title: kit.name, body: "Ante cualquier duda, consulta este manual antes de publicar." }) });
  return pages;
}

/**
 * Crea el manual de marca desde el kit del proyecto. Si `deckId` ya es un manual, lo vuelve a generar en su sitio
 * (la persona puede deshacerlo). Todo lo que queda son capas normales que se pueden editar antes de exportar.
 */
export function buildBrandManual(doc: StudioDocument, o: { deckId?: string } = {}): { doc: StudioDocument; deck: Deck } {
  const id = o.deckId ?? uid("deck");
  const old = deckById(doc, id);
  if (old && old.kind !== "manual") return { doc, deck: old };
  let next = old ? old.slides.reduce((d, slide) => removeSlideBoard(d, slide), doc) : doc;
  if (old) next = withDecks(next, (list) => list.map((d) => (d.id === id ? { ...d, slides: [] } : d)));
  else next = addDeck(next, { id, kind: "manual", name: `Manual de marca · ${brandOf(doc).name}` }).doc;
  if (!deckById(next, id)) return { doc, deck: { id, name: "Manual de marca", kind: "manual", slides: [] } };
  // Los ids dependen del manual: repetir la orden con los mismos datos da lo mismo.
  let n = 0;
  for (const p of manualPages(next)) {
    let slideId = `${id}-${++n}`;
    while (next.artboards.some((a) => a.id === slideId)) slideId = `${id}-${++n}`;
    next = insertSlide(next, id, slideId, p.name, p.build);
  }
  return { doc: next, deck: deckById(next, id)! };
}

/** Valida lo que vino del archivo: solo mesas que existen, cada una en una sola presentación. */
export function normalizeDecks(raw: unknown, ids: Set<string>): Deck[] {
  const used = new Set<string>(); const seen = new Set<string>();
  const out: Deck[] = [];
  for (const d of (Array.isArray(raw) ? raw : []).slice(0, MAX_DECKS) as any[]) {
    if (!d || typeof d.id !== "string" || !d.id || d.id.length > 200 || seen.has(d.id) || !Array.isArray(d.slides)) continue;
    seen.add(d.id);
    const slides = (d.slides as unknown[]).filter((s): s is string => typeof s === "string" && ids.has(s) && !used.has(s) && !!used.add(s)).slice(0, MAX_DECK_SLIDES);
    out.push({ id: d.id, name: typeof d.name === "string" && d.name ? d.name.slice(0, 100) : "Presentación", kind: d.kind === "manual" ? "manual" : "presentacion", slides });
  }
  return out;
}
