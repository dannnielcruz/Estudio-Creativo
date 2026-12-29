/**
 * Ajustes de un proyecto (ADR 0059): lo que se define al crearlo y se puede cambiar después.
 * `buildProject` convierte esas elecciones en un documento real; aquí no hay nada que no tenga efecto
 * en el lienzo o en la exportación.
 */
import { createDocument, clampSize } from "./document";
import { uid } from "./ids";
import { newComposition } from "./motion";
import { normalizeFps } from "./timebase";
import { MAX_GUIDES } from "./guides";
import { createUiData, newGrid, updateNode, addScreen, brandPalette, hex2hsl, hsl2hex, type Harmony } from "./ui";
import { DEFAULT_BRAND, createCarousel, createIconProject, addBookPage, formatById, iconTemplateById, platformLabel, setBrandPalette, textOn } from "./content";
import { setColorMode } from "./cmyk";
import type { Artboard, DocGuide, DocSetup, DocUnit, StudioDocument } from "./types";

export const UNITS: { id: DocUnit; label: string }[] = [
  { id: "px", label: "Píxeles" }, { id: "mm", label: "Milímetros" }, { id: "cm", label: "Centímetros" }, { id: "in", label: "Pulgadas" }, { id: "pt", label: "Puntos" },
];
export const MAX_BLEED_MM = 10;
export const MIN_DPI = 1, MAX_DPI = 2400;
export const DEFAULT_AUDIO = { sampleRate: 48000 as const, channels: 2 as const };

const perInch: Record<Exclude<DocUnit, "px">, number> = { in: 1, mm: 25.4, cm: 2.54, pt: 72 };
export const clampDpi = (d: number) => (Number.isFinite(d) ? Math.max(MIN_DPI, Math.min(MAX_DPI, Math.round(d))) : 72);
export const unitToPx = (v: number, unit: DocUnit, dpi: number) => (unit === "px" ? v : (v / perInch[unit]) * dpi);
export function pxToUnit(px: number, unit: DocUnit, dpi: number): number {
  if (unit === "px") return Math.round(px);
  const v = (px / dpi) * perInch[unit];
  // Décimas en milímetros y puntos (un A4 se lee 210 × 297), centésimas en cm y pulgadas.
  const k = unit === "mm" || unit === "pt" ? 10 : 100;
  return Math.round(v * k) / k;
}

export const audioSettings = (doc: Pick<StudioDocument, "setup">) => doc.setup?.audio ?? DEFAULT_AUDIO;

/** Quita lo que coincide con el comportamiento por defecto y repara valores fuera de rango. */
export function normalizeSetup(raw: unknown): DocSetup | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, any>; const out: DocSetup = {};
  if (r.unit !== "px" && UNITS.some((u) => u.id === r.unit)) out.unit = r.unit;
  if (typeof r.dpi === "number" && Number.isFinite(r.dpi)) out.dpi = clampDpi(r.dpi);
  if (typeof r.bleedMm === "number" && r.bleedMm > 0) out.bleedMm = Math.min(MAX_BLEED_MM, r.bleedMm);
  const a = r.audio;
  if (a && typeof a === "object") {
    const sampleRate = a.sampleRate === 44100 ? 44100 : 48000, channels = a.channels === 1 ? 1 : 2;
    if (sampleRate !== 48000 || channels !== 2) out.audio = { sampleRate, channels };
  }
  return Object.keys(out).length ? out : undefined;
}

export function withSetup(doc: StudioDocument, patch: Partial<DocSetup>): StudioDocument {
  const next = normalizeSetup({ ...doc.setup, ...patch });
  const { setup: _old, ...rest } = doc;
  return { ...(rest as StudioDocument), ...(next ? { setup: next } : {}), updatedAt: Date.now() };
}

/** Cambia los fotogramas por segundo del proyecto: la línea de tiempo de Video y las composiciones de Motion. */
export function setProjectFps(doc: StudioDocument, fps: number): StudioDocument {
  const f = normalizeFps(Math.max(1, fps), 120);
  return { ...doc, timeline: { ...doc.timeline, fps: f, comps: doc.timeline.comps.map((c) => ({ ...c, fps: f })) }, updatedAt: Date.now() };
}

/** Guías en los cuatro márgenes de cada caja (lienzo, mesas o páginas). No se exportan. */
export function marginGuides(doc: StudioDocument, marginPx: number, boxes: Pick<Artboard, "x" | "y" | "width" | "height">[] = doc.artboards): StudioDocument {
  const m = Math.round(marginPx);
  if (!(m > 0)) return doc;
  const list: DocGuide[] = [...(doc.guides ?? [])];
  const add = (axis: DocGuide["axis"], pos: number) => {
    if (list.length < MAX_GUIDES && !list.some((g) => g.axis === axis && g.pos === pos)) list.push({ id: uid("guide"), axis, pos });
  };
  for (const b of boxes) {
    if (m * 2 >= Math.min(b.width, b.height)) continue;
    add("x", b.x + m); add("x", b.x + b.width - m); add("y", b.y + m); add("y", b.y + b.height - m);
  }
  return list.length ? { ...doc, guides: list, updatedAt: Date.now() } : doc;
}

export type ProjectKind = "foto" | "dibujo" | "vector" | "revelado" | "video" | "motion" | "ui" | "marca" | "contenido";
export type ContentKind = "post" | "carousel" | "icon" | "document";

export interface ProjectSpec {
  workspace: ProjectKind;
  name: string;
  /** Siempre en píxeles. */
  width: number;
  height: number;
  unit: DocUnit;
  dpi: number;
  /** Guardar la resolución en el proyecto (cambia el tamaño físico al exportar). */
  keepDpi: boolean;
  background: string | null;
  cmyk: boolean;
  bleedMm: number;
  marginPx: number;
  fps: number;
  /** Segundos (Motion). */
  duration: number;
  sampleRate: 48000 | 44100;
  channels: 1 | 2;
  /** Mesas de trabajo (Vector). */
  artboards: number;
  ui: { deviceId: string | null; screens: number; columns: number; gutter: number; margin: number };
  content: { kind: ContentKind; formatId: string; slides: number; iconTemplate: string; pages: number; /** Fondo de carrusel e ícono; sin valor = colores de la plantilla. */ fill?: string | null };
  brand: { base: string; harmony: Harmony; heading: string; body: string };
}

const count = (v: number, max: number) => Math.max(1, Math.min(max, Math.round(v) || 1));
/** Modos cuyo resultado puede ir a imprenta: admiten CMYK, sangrado y márgenes. */
export const isPrintable = (s: Pick<ProjectSpec, "workspace" | "content">) =>
  s.workspace === "foto" || s.workspace === "dibujo" || s.workspace === "vector" || (s.workspace === "contenido" && s.content.kind === "document");

/**
 * Fondo elegido para carrusel e ícono, que nacen con una capa «Fondo» de la plantilla: se repinta esa capa (o se quita
 * si es transparente) y el texto pasa a un color que se lea. `undefined` deja los colores de la marca.
 */
function paintBackground(doc: StudioDocument, fill: string | null | undefined): StudioDocument {
  if (fill === undefined) return doc;
  if (!doc.layers.some((l) => l.name === "Fondo")) return { ...doc, background: fill };
  if (fill === null) return { ...doc, background: null, layers: doc.layers.filter((l) => l.name !== "Fondo") };
  const ink = textOn(fill);
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.name === "Fondo") return { ...l, fill } as typeof l;
      if (l.kind === "text" && l.name !== "Llamada a la acción") return { ...l, color: ink };
      return l.name === "Forma" ? ({ ...l, fill: ink } as typeof l) : l;
    }),
  };
}

export function buildProject(spec: ProjectSpec): StudioDocument {
  const ws = spec.workspace;
  let doc = createDocument({ name: spec.name.trim() || "Sin título", width: spec.width, height: spec.height, background: spec.background });

  if (ws === "video" || ws === "motion") doc = setProjectFps(doc, spec.fps);
  if (ws === "motion") {
    const c = newComposition("Composición 1", doc.timeline.fps, spec.duration);
    doc = { ...doc, timeline: { ...doc.timeline, comps: [c], activeComp: c.id } };
  }

  if (ws === "vector" && spec.artboards > 1) {
    const n = count(spec.artboards, 50), gap = Math.max(40, Math.round(doc.width * 0.08));
    const boards: Artboard[] = Array.from({ length: n }, (_, i) => (i === 0 ? doc.artboards[0] : { id: uid("ab"), name: `Mesa ${i + 1}`, x: i * (doc.width + gap), y: 0, width: doc.width, height: doc.height }));
    doc = { ...doc, artboards: boards };
  }

  if (ws === "ui") {
    let ui = createUiData();
    const n = count(spec.ui.screens, 20);
    for (let i = 0; i < n; i++) {
      const r = addScreen(ui, ui.pages[0].id, { deviceId: spec.ui.deviceId ?? undefined, w: doc.width, h: doc.height, name: n > 1 ? `Pantalla ${i + 1}` : undefined });
      ui = updateNode(r.ui, r.id, {
        fill: spec.background,
        grids: spec.ui.columns > 0 ? [newGrid("columns", { count: count(spec.ui.columns, 48), gutter: Math.max(0, spec.ui.gutter), margin: Math.max(0, spec.ui.margin) })] : [],
      });
    }
    doc = { ...doc, ui };
  }

  if (ws === "contenido") {
    const c = spec.content;
    const size = { width: doc.width, height: doc.height };
    if (c.kind === "icon") {
      const t = iconTemplateById(c.iconTemplate);
      if (t) doc = paintBackground(createIconProject(doc, t.id, spec.name.trim() || undefined, size.width).doc, c.fill);
    } else if (c.kind === "carousel") {
      doc = paintBackground(createCarousel(doc, { formatId: c.formatId, slides: c.slides, size }).doc, c.fill);
    } else if (c.kind === "post") {
      const f = formatById(c.formatId);
      if (f) {
        const name = f.width === size.width && f.height === size.height ? `${platformLabel(f.platform)} · ${f.name}` : "Publicación";
        doc = { ...doc, artboards: [{ ...doc.artboards[0], name, ...size }] };
      }
    } else {
      doc = { ...doc, artboards: [{ ...doc.artboards[0], name: "Página 1" }] };
      for (let i = 1; i < count(c.pages, 200); i++) doc = addBookPage(doc).doc;
    }
  }

  if (ws === "marca") {
    const [h, s] = hex2hsl(spec.brand.base);
    const p = brandPalette(spec.brand.base, spec.brand.harmony);
    doc = { ...doc, brand: { ...DEFAULT_BRAND, name: spec.name.trim() || DEFAULT_BRAND.name, fonts: { heading: spec.brand.heading, body: spec.brand.body }, logos: [] } };
    doc = setBrandPalette(doc, [spec.brand.base, p[0], p[4], hsl2hex(h, s * 0.25, 96), hsl2hex(h, s * 0.35, 12)]);
  }

  if (isPrintable(spec)) {
    if (spec.cmyk) doc = setColorMode(doc, "cmyk");
    doc = marginGuides(doc, spec.marginPx);
  }

  return withSetup(doc, {
    unit: ws === "video" || ws === "motion" || ws === "ui" ? undefined : spec.unit,
    dpi: spec.keepDpi ? spec.dpi : undefined,
    bleedMm: isPrintable(spec) ? spec.bleedMm : undefined,
    audio: ws === "video" ? { sampleRate: spec.sampleRate, channels: spec.channels } : undefined,
  });
}

/** Tamaño de lienzo ya recortado a los límites del documento. */
export const clampCanvas = (w: number, h: number) => ({ width: clampSize(w), height: clampSize(h) });
