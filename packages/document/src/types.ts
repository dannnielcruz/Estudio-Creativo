import type { CharTypography, ParagraphFormat, Typography } from "./typography";
import type { MediaItem, VTrack } from "./video";
import type { LutItem } from "./lut";
import type { Composition } from "./motion";
import type { LocalAdjust } from "./localadj";

import type { UiData } from "./ui/types";
import type { BrandKit } from "./content/brand";
import type { ContentData } from "./content/social";
export type BlendMode =
  | "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten"
  | "color-dodge" | "color-burn" | "hard-light" | "soft-light"
  | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";

export const BLEND_MODES: BlendMode[] = [
  "normal", "multiply", "screen", "overlay", "darken", "lighten",
  "color-dodge", "color-burn", "hard-light", "soft-light",
  "difference", "exclusion", "hue", "saturation", "color", "luminosity",
];

/** Repetidor (ADR 0050): dibuja la capa varias veces; cada copia suma un desplazamiento, giro, escala y opacidad. */
export interface Repeater {
  /** total de copias incluida la original, 2–100 */
  copies: number;
  dx: number;
  dy: number;
  /** grados que gira cada copia respecto a la anterior, alrededor del centro de la capa */
  rotate: number;
  /** factor de escala acumulado por copia (1 = igual) */
  scale: number;
  /** factor de opacidad acumulado por copia (1 = igual) */
  opacity: number;
}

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
  /** Máscara de capa: el canal alfa del asset decide qué parte de la capa se ve. Ausente = sin máscara. */
  mask?: LayerMask;
  /** Recortar a la capa inferior: la capa solo se ve donde la capa base de debajo tiene contenido. */
  clip?: boolean;
  /** Píxeles transparentes bloqueados: pintar y rellenar solo cambian el color de lo ya pintado. */
  alphaLock?: boolean;
  /** Capa de referencia: el bote rellena las otras capas siguiendo sus líneas. */
  reference?: boolean;
  /** Estilos de capa (sombra, brillo, trazo). Ausente = sin estilos. */
  fx?: LayerFx;
  /** Repetidor; ausente = una sola copia. */
  repeater?: Repeater;
}

/** Estilos de capa no destructivos; cada efecto se puede activar o apagar sin perder sus valores. */
export interface LayerFx {
  shadow?: { enabled: boolean; color: string; opacity: number; dx: number; dy: number; blur: number };
  glow?: { enabled: boolean; color: string; opacity: number; size: number };
  stroke?: { enabled: boolean; color: string; opacity: number; width: number; position: "outside" | "inside" };
  /** Colores y degradados apilados sobre el contenido, de abajo arriba. No cambian su silueta. */
  overlays?: FxOverlay[];
}
export interface FxOverlay { id: string; enabled: boolean; opacity: number; paint: string | Gradient }
export const MAX_OVERLAYS = 16;

/**
 * Máscara de capa. Vive en una imagen (`assetId`, el alfa es la visibilidad: 255 = visible) cuya caja
 * (`x, y, width, height`) se mide desde el origen de la capa, así que se mueve y escala con ella.
 * Fuera de esa caja la visibilidad es `outside`.
 */
export interface LayerMask {
  assetId: string;
  x: number; y: number; width: number; height: number;
  outside: 0 | 255;
  enabled: boolean;
}

export interface RasterLayer extends LayerBase {
  kind: "raster";
  assetId: string | null; // null = transparent
  width: number;
  height: number;
  /** Ajustes de Revelado (no destructivos). Ausente = sin ajustes. */
  adjustments?: Adjustments;
  /** Capa de ajuste: sin imagen propia, aplica `adjustments` a todo lo que hay debajo (la máscara limita dónde). */
  adjustsBelow?: boolean;
  /** Ajustes locales de Revelado (degradado, radial, pincel). Ausente = ninguno. */
  local?: LocalAdjust[];
  /** Giro no destructivo en grados alrededor del centro; el bitmap original no se toca. Ausente = 0. */
  rotation?: number;
  /** Objeto inteligente: la imagen es el original incrustado; no se edita en píxeles (sí transformar, ajustar, estilos y máscara). */
  smart?: boolean;
  /** Objeto inteligente vinculado a un archivo externo (solo escritorio). La imagen incrustada es la última copia leída; `mtime`/`size` son la firma del archivo en ese momento. */
  link?: SmartLink;
  /** Catálogo de fotos de Revelado: valoración, marca, etiqueta de color y palabras clave (ADR 0052). */
  meta?: import("./catalog").PhotoMeta;
}

export interface SmartLink {
  path: string;
  mtime: number;
  size: number;
}

export interface TextLayer extends LayerBase, Typography {
  kind: "text";
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  align: "left" | "center" | "right";
  /** Interlineado como múltiplo del tamaño (1.2 por defecto). */
  lineHeight?: number;
  /** Espaciado entre letras en px (0 por defecto). */
  letterSpacing?: number;
  underline?: boolean;
  /** Texto en cuadro: ancho en px al que se ajustan las líneas. Ausente = texto libre (sin cuadro). */
  boxWidth?: number;
  /** Alto del marco: el texto que no quepa pasa al siguiente marco enlazado. */
  boxHeight?: number;
  /** Id del siguiente marco de la misma historia (texto enlazado, ADR 0093). */
  nextFrame?: string;
  /** Giro libre en grados, alrededor del centro del texto. */
  rotation?: number;
  /** Capa de trazado (`PathLayer`) sobre la que corre el texto. */
  pathId?: string;
  /** Dónde empieza (según `align`) sobre el trazado, 0–100 % de su longitud. */
  pathOffset?: number;
  /** Estilo de párrafo (de Contenido) al que está vinculado este texto. */
  styleId?: string;
  /** Tramos con estilo propio; lo demás usa el estilo de la capa. */
  runs?: TextRun[];
  /** Deformación del texto (arco, bandera…); sigue siendo texto editable. No aplica sobre trazado. */
  warp?: TextWarp;
}
/** `bend` de -1 a 1. */
export interface TextWarp {
  preset: EnvelopePreset; bend: number; vertical: boolean;
  /** Malla libre sobre la caja del texto (puntos en 0..1); si está, sustituye a la forma prediseñada. */
  mesh?: { cols: number; rows: number; points: { x: number; y: number }[] };
}
export interface TextRunStyle extends CharTypography, ParagraphFormat { color?: string; bold?: boolean; italic?: boolean; underline?: boolean; fontFamily?: string; fontSize?: number; letterSpacing?: number }
/** `start` y `end` son índices sobre `text`. */
export interface TextRun extends TextRunStyle { start: number; end: number }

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
/** Un aspecto de letra con nombre, para aplicarlo a una selección o a todo un texto. */
export interface CharStylePreset { id: string; name: string; style: TextRunStyle }

export interface Subpath { closed: boolean; nodes: Anchor[] }

export interface GradientStop { offset: number; color: string }
export interface Gradient {
  type: "linear" | "radial" | "conic";
  /** grados, 0 = de izquierda a derecha (lineal); en el cónico, dónde empieza el giro (0 = a la derecha, sentido horario) */
  angle: number;
  stops: GradientStop[];
  /** Tamaño (largo del lineal o radio del radial) respecto a la caja de la forma: 1 = justo la forma. Sin efecto en el cónico. */
  scale?: number;
}
/** Límites de `Gradient.scale`. */
export const GRADIENT_SCALE = { min: 0.1, max: 4 };
/** Motivos de relleno repetidos (ADR 0043). */
export type PatternKind = "dots" | "stripes" | "grid" | "checker" | "zigzag" | "diamonds";
export const PATTERN_KINDS: PatternKind[] = ["dots", "stripes", "grid", "checker", "zigzag", "diamonds"];
export interface Pattern {
  type: "pattern";
  kind: PatternKind;
  /** color del motivo */
  fg: string;
  /** color de fondo; null = transparente */
  bg: string | null;
  /** lado de la baldosa en px del documento */
  size: number;
  /** giro del motivo en grados */
  angle: number;
}
/** Malla de degradado: un color en cada punto de una rejilla de (cols+1)×(rows+1), por filas. */
export interface MeshPaint {
  type: "mesh";
  cols: number;
  rows: number;
  colors: string[];
  /** posición de cada punto en 0..1 de la caja de la forma */
  points: { x: number; y: number }[];
}
export type Paint = string | Gradient | Pattern | MeshPaint;

export type LineCap = "butt" | "round" | "square";
export type LineJoin = "miter" | "round" | "bevel";

/** Pincel de arte/dispersión (ADR 0045): el trazo se sustituye por copias de una forma a lo largo del trazado. */
export type BrushShape = "circle" | "square" | "diamond" | "star" | "leaf" | "arrow";
export interface PathBrush {
  shape: BrushShape;
  /** tamaño de cada copia en px */
  size: number;
  /** separación entre copias, % del tamaño (100 = se tocan) */
  spacing: number;
  /** desviación máxima perpendicular al trazado, px */
  scatter: number;
  /** variación aleatoria del tamaño, 0–100 % */
  sizeJitter: number;
  /** variación aleatoria del giro, 0–180° */
  rotateJitter: number;
  /** girar cada copia según la dirección del trazado */
  follow: boolean;
  taper: "none" | "end" | "both";
  seed: number;
}

export type EnvelopePreset = "arc" | "arch" | "bulge" | "flag" | "wave" | "fish" | "rise" | "squeeze" | "inflate";
export type EnvelopeWarp =
  | { type: "preset"; preset: EnvelopePreset; /** -1..1 */ bend: number; vertical: boolean }
  | { type: "mesh"; cols: number; rows: number; points: { x: number; y: number }[] };
/** Envoltura no destructiva: `subpaths` de la capa = `m` aplicada a `source` deformado dentro de `box`. */
export interface Envelope {
  /** las capas envueltas juntas comparten id */
  id: string;
  source: Subpath[];
  box: { x: number; y: number; width: number; height: number };
  warp: EnvelopeWarp;
  m: [number, number, number, number, number, number];
}
/** Pintura interactiva: el relleno es el recinto de `sources` que contiene `seed` (coordenadas de documento). */
export interface LivePaint { sources: string[]; seed: { x: number; y: number }; sig: string }

/** Ancho del trazo en la posición `t` (0..1 de la longitud): `l` y `r` son múltiplos de medio grosor a cada lado. */
export interface WidthPoint { t: number; l: number; r: number }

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
  /** envoltura activa (se invalida sola si se editan los nodos) */
  envelope?: Envelope;
  /** recinto de pintura interactiva */
  live?: LivePaint;
  /** forma hecha por fórmula (ADR 0083) */
  generator?: import("./generative").Generator;
  /** Ancho variable del trazo (ADR 0132); sin puntos, el grosor es uniforme. */
  widths?: WidthPoint[];
  /** pincel de arte o dispersión; si existe, sustituye al trazo normal */
  brush?: PathBrush;
  /** Si existe, este trazado forma parte de una instancia del símbolo `id`; `w`/`h` = tamaño del maestro con el que se generó (ADR 0052). */
  symbol?: { id: string; w: number; h: number };
}

export type Layer = RasterLayer | TextLayer | ShapeLayer | PathLayer;

export interface CurvePoint { x: number; y: number } // 0..1
export interface Curves { rgb: CurvePoint[]; r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[] }
export interface HslBand { h: number; s: number; l: number } // -100..100
export interface Levels { black: number; white: number; gamma: number; outBlack: number; outWhite: number }
/** Ajustes de revelado. Valores en -100..100 salvo exposición (-5..5) y nitidez (0..100). */
export type SelectiveRange = "reds" | "yellows" | "greens" | "cyans" | "blues" | "magentas" | "whites" | "neutrals" | "blacks";
export interface SelectiveColor {
  /** Relativo (proporcional a la tinta que ya hay) o absoluto. Ausente = relativo. */
  absolute?: boolean;
  ranges: Partial<Record<SelectiveRange, [number, number, number, number]>>;
}
/** `fuzziness` 1..200 (tolerancia); `h` -180..180 grados; `s` y `l` -100..100. */
export interface ReplaceColor { from: string; fuzziness: number; h: number; s: number; l: number }

/** Posición en el círculo de color (`x`, `y` en -1..1, `y` hacia arriba, rojo a la derecha) y luminosidad -100..100. */
export interface ColorWheel { x: number; y: number; l: number }
export type WheelId = "lift" | "gamma" | "gain" | "offset";
export type ColorWheels = Partial<Record<WheelId, ColorWheel>>;

export interface Adjustments {
  exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  temperature: number; tint: number; vibrance: number; saturation: number;
  clarity: number; sharpen: number; vignette: number;
  /** Neblina (−100 añade, +100 quita), textura, grano, reducción de ruido (0..100). */
  dehaze: number; texture: number; grain: number; denoise: number;
  /** Corrección de lente (ADR 0052): distorsión (+ corrige barril, − cojín), viñeteo (aclara las esquinas) y aberración cromática lateral (rojo/azul). */
  lensDistortion: number; lensVignette: number; lensCa: number;
  /** Graduación de color: tono (0..360) y saturación (0..100) de sombras y de luces. */
  toneShadowHue: number; toneShadowSat: number; toneHighHue: number; toneHighSat: number;
  curves: Curves;
  /** Niveles de Photoshop: punto negro, blanco y gamma de entrada, y salida (0..255). Ausente = sin cambio. */
  levels?: Levels;
  /** Ruedas de color primarias (sombras, medios, luces y desplazamiento). Ausente = sin cambio. */
  wheels?: ColorWheels;
  /** Mapa de degradado: la luz de cada píxel elige un color entre `from` (sombras) y `to` (luces). Ausente = sin cambio. */
  gradientMap?: { from: string; to: string };
  /** Color selectivo (Photoshop): tintas cian, magenta, amarillo y negro (-100..100) por gama de color. Ausente = sin cambio. */
  selective?: SelectiveColor;
  /** Reemplazar color: los píxeles parecidos a `from` cambian de tono, saturación y luminosidad. Ausente = sin cambio. */
  replaceColor?: ReplaceColor;
  /** 8 bandas: rojo, naranja, amarillo, verde, aguamarina, azul, morado, magenta */
  hsl: HslBand[];
}

/** Selección guardada: el canal alfa del asset es la cobertura 0..255 dentro de su caja (coordenadas del documento al guardar). */
export interface SavedChannel {
  id: string;
  name: string;
  assetId: string;
  x: number; y: number; width: number; height: number;
  /** Tamaño del documento al guardarla; si cambió, al cargarla se ajusta. */
  docWidth: number; docHeight: number;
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
 * Línea de tiempo del proyecto: un solo contenedor para todo lo temporal (ADR 0001).
 * - Reloj y medios comunes: `fps`, `media` (catálogo único; los bytes viajan aparte).
 * - `tracks`: pistas de clips (video, audio, títulos), con sus fotogramas clave.
 * - `comps`/`activeComp`: composiciones con animación por capa (capas del documento).
 * Video y Motion son vistas (`getVideo`, `getMotion`) sobre este mismo objeto.
 */
export interface Timeline {
  duckDb?: number;
  /** Salida general del mezclador de Video (ADR 0126). */
  master?: import("./video").MasterMix;
  fps: number;
  media: Record<string, MediaItem>;
  tracks: VTrack[];
  comps: Composition[];
  activeComp: string;
  /** LUT 3D de color del proyecto (Video), por id. */
  luts?: Record<string, LutItem>;
  /** Marcadores de la línea de tiempo (Video). */
  markers?: import("./videofx").TimelineMarker[];
  /** Secuencias anidadas de Video, por id, y cuáles están abiertas para editar. */
  sequences?: Record<string, import("./video").VSequence>;
  seqPath?: string[];
}


/** Guía de alineación: línea vertical (`x`) u horizontal (`y`) a `pos` píxeles. No se exporta ni se imprime. */
export interface DocGuide { id: string; axis: "x" | "y"; pos: number }

/** Grupo de capas: sus miembros son las capas con el mismo `groupId`, contiguas en la pila. */
export interface LayerGroup {
  id: string;
  name: string;
  collapsed?: boolean;
  visible?: boolean;
  opacity?: number;
  blendMode?: BlendMode;
}

export type DocUnit = "px" | "mm" | "cm" | "in" | "pt";
/** Ajustes del proyecto (ADR 0059). Todo opcional: ausente = comportamiento de siempre. */
export interface DocSetup {
  /** Unidad en la que se muestran las medidas en los ajustes. Ausente = píxeles. */
  unit?: DocUnit;
  /** Resolución en píxeles por pulgada: define el tamaño físico en PDF, TIFF, PNG y JPG. */
  dpi?: number;
  /** Sangrado propuesto al exportar para imprenta. */
  bleedMm?: number;
  /** Audio de la exportación de video. Ausente = 48 kHz estéreo. */
  audio?: { sampleRate: 48000 | 44100; channels: 1 | 2 };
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
  /** Guion de voz y permisos de las voces clonadas (ADR 0064). Ausente hasta que se usa. */
  voice?: import("./voice/project").VoiceData;
  /** Diseño de interfaces (espacio UI / Web). Ausente hasta que se usa. */
  ui?: UiData;
  /** Kit de marca (logos, colores, tipografías) compartido por todos los espacios. Ausente hasta que se usa. */
  brand?: BrandKit;
  /** Datos del espacio Contenido (carruseles, íconos): solo referencias a mesas. */
  content?: ContentData;
  /** Guías de alineación (reglas). Ausente si no hay. */
  guides?: DocGuide[];
  /** Pizarra del proyecto (ADR 0094). */
  board?: import("./board").BoardData;
  /** Datos de los grupos de capas (Foto): nombre, plegado, visibilidad, opacidad y mezcla. Ausente = grupos con valores por defecto (ADR 0039). */
  groups?: LayerGroup[];
  /** Selecciones guardadas (canales alfa), con nombre (ADR 0048). Ausente = ninguna. */
  channels?: SavedChannel[];
  /** Estilos de carácter guardados (ADR 0086). */
  charStyles?: CharStylePreset[];
  /** Símbolos de Vector: dibujo maestro reutilizable; sus instancias son grupos de trazados marcados con `symbol` (ADR 0052). Ausente = ninguno. */
  symbols?: import("./symbols").SymbolDef[];
  /** Modo de color del documento. Ausente = RGB. `cmyk`: vista y exportación de imagen como saldrían impresas, colores nuevos dentro de gamut (ADR 0026). */
  colorMode?: "cmyk";
  /** Tintas exactas y negro puro del documento CMYK (ADR 0107). Ausente = todo se convierte. */
  print?: import("./inks").PrintData;
  /** Unidades, resolución, sangrado y audio del proyecto (ADR 0059). */
  setup?: DocSetup;
  /** Comentarios y visto bueno (ADR 0120). No se dibujan ni se exportan. Ausente = ninguno. */
  review?: import("./review").ReviewData;
  /** Cliente, carpeta y etiquetas para encontrar el proyecto (ADR 0121). */
  info?: import("./review").ProjectInfo;
  createdAt: number;
  updatedAt: number;
}
