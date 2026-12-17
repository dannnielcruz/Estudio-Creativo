import type { MediaItem, VTrack } from "./video";

import type { UiData } from "./ui/types";
export type BlendMode =
  | "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten"
  | "color-dodge" | "color-burn" | "hard-light" | "soft-light"
  | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";

export const BLEND_MODES: BlendMode[] = [
  "normal", "multiply", "screen", "overlay", "darken", "lighten",
  "color-dodge", "color-burn", "hard-light", "soft-light",
  "difference", "exclusion", "hue", "saturation", "color", "luminosity",
];

export interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..1
  blendMode: BlendMode;
  x: number;
  y: number;
  /** Capas con el mismo groupId se seleccionan y mueven juntas (Vector). */
  groupId?: string | null;
}

export interface RasterLayer extends LayerBase {
  kind: "raster";
  assetId: string | null; // null = transparent
  width: number;
  height: number;
  /** Ajustes de Revelado (no destructivos). Ausente = sin ajustes. */
  adjustments?: Adjustments;
}

export interface TextLayer extends LayerBase {
  kind: "text";
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  align: "left" | "center" | "right";
}

export type ShapeType = "rect" | "ellipse" | "line";

export interface ShapeLayer extends LayerBase {
  kind: "shape";
  shape: ShapeType;
  width: number;
  height: number; // for "line", end point offset (can be negative)
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
}

/** Punto de ancla Bézier. Las manijas son desplazamientos relativos al ancla (0,0 = sin manija). */
export interface Anchor { x: number; y: number; inX: number; inY: number; outX: number; outY: number }
export interface Subpath { closed: boolean; nodes: Anchor[] }

export interface GradientStop { offset: number; color: string }
export interface Gradient {
  type: "linear" | "radial";
  /** grados, 0 = de izquierda a derecha (solo lineal) */
  angle: number;
  stops: GradientStop[];
}
export type Paint = string | Gradient;

export type LineCap = "butt" | "round" | "square";
export type LineJoin = "miter" | "round" | "bevel";

/** Trazado vectorial. Las coordenadas de los nodos son locales; la capa se ubica con x, y. */
export interface PathLayer extends LayerBase {
  kind: "path";
  subpaths: Subpath[];
  fill: Paint | null;
  stroke: Paint | null;
  strokeWidth: number;
  dash: number[];
  cap: LineCap;
  join: LineJoin;
  miterLimit: number;
  fillRule: "nonzero" | "evenodd";
}

export type Layer = RasterLayer | TextLayer | ShapeLayer | PathLayer;

export interface CurvePoint { x: number; y: number } // 0..1
export interface Curves { rgb: CurvePoint[]; r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[] }
export interface HslBand { h: number; s: number; l: number } // -100..100
/** Ajustes de revelado. Valores en -100..100 salvo exposición (-5..5) y nitidez (0..100). */
export interface Adjustments {
  exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  temperature: number; tint: number; vibrance: number; saturation: number;
  clarity: number; sharpen: number; vignette: number;
  curves: Curves;
  /** 8 bandas: rojo, naranja, amarillo, verde, aguamarina, azul, morado, magenta */
  hsl: HslBand[];
}

export interface Asset {
  id: string;
  mime: string;
  /** data URL (base64) */
  src: string;
  width: number;
  height: number;
}

export interface Artboard {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Reloj y medios compartidos del proyecto (modelo común de Video, Motion y futuros espacios).
 * `fps` es la velocidad de fotogramas del proyecto; `media` es el catálogo único de medios
 * (metadatos; los bytes viajan aparte). Ver docs/adr/0001.
 */
export interface Timeline {
  fps: number;
  media: Record<string, MediaItem>;
}

/** Pistas del espacio Video (el reloj y los medios viven en `Timeline`). */
export interface VideoData { tracks: VTrack[] }

import type { Motion } from "./motion";

export interface StudioDocument {
  id: string;
  name: string;
  width: number;
  height: number;
  background: string | null; // null = transparent
  /** bottom -> top (last item is drawn last / on top) */
  layers: Layer[];
  artboards: Artboard[];
  assets: Record<string, Asset>;
  timeline: Timeline;
  /** Espacio de Video: pistas y clips. fps y medios viven en `timeline`. */
  video?: VideoData;
  /** Composiciones y fotogramas clave del espacio Motion (opcional). */
  motion?: Motion;
  /** Diseño de interfaces (espacio UI / Web). Ausente hasta que se usa. */
  ui?: UiData;
  createdAt: number;
  updatedAt: number;
}
