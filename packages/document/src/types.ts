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
}

export interface RasterLayer extends LayerBase {
  kind: "raster";
  assetId: string | null; // null = transparent
  width: number;
  height: number;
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

export type Layer = RasterLayer | TextLayer | ShapeLayer;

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

/** Placeholder: shared timeline used by Video / Motion workspaces later. */
export interface Timeline {
  fps: number;
  duration: number; // seconds
  tracks: { id: string; name: string; kind: "video" | "audio" | "motion"; clips: unknown[] }[];
}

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
  createdAt: number;
  updatedAt: number;
}
