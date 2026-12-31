import { TYPOGRAPHY_KEYS, type Typography } from "../typography";
import type { Paint } from "../types";
import type { Corners, UiShape } from "./shape";

/** Modelo del espacio UI / Web. Vive dentro del documento compartido (`doc.ui`). */

export type UiNodeType = "frame" | "rect" | "ellipse" | "text" | "image" | "instance";
export type Sizing = "fixed" | "hug" | "fill";
export type Align = "start" | "center" | "end";
export type PrimaryAlign = Align | "between";

export interface AutoLayout {
  dir: "row" | "column";
  gap: number;
  padT: number; padR: number; padB: number; padL: number;
  /** Eje principal (en row = horizontal). */
  primary: PrimaryAlign;
  /** Eje transversal. Un hijo con tamaño "fill" en este eje se estira. */
  counter: Align;
  /** Ajuste de línea: si no caben en el eje principal, los hijos pasan a otra línea. Solo con el eje principal de tamaño fijo o fill. */
  wrap?: boolean;
  /** Espacio entre líneas con `wrap` (por defecto, el mismo `gap`). */
  counterGap?: number;
  /** Cuadrícula CSS (en lugar de fila/columna): columnas iguales; los hijos se acomodan por filas. `gap` = entre columnas, `counterGap` = entre filas. */
  grid?: { cols: number };
}

export type ConstraintH = "left" | "right" | "leftright" | "center" | "scale";
export type ConstraintV = "top" | "bottom" | "topbottom" | "center" | "scale";
export interface Constraints { h: ConstraintH; v: ConstraintV }

export interface LayoutGrid {
  id: string;
  kind: "columns" | "rows" | "grid";
  /** columns/rows: cantidad. grid: tamaño de celda en `size`. */
  count: number;
  size: number;
  gutter: number;
  margin: number;
  align: "stretch" | "start" | "center" | "end";
  color: string;
  visible: boolean;
}

export interface ShadowEffect { kind: "shadow"; x: number; y: number; blur: number; spread: number; color: string; inner?: boolean }
export interface BlurEffect { kind: "blur"; radius: number }
export type Effect = ShadowEffect | BlurEffect;

export type TransitionType = "instant" | "dissolve" | "slide-left" | "slide-right" | "slide-up" | "slide-down" | "smart";
export interface Transition { type: TransitionType; duration: number; easing: "linear" | "ease" | "ease-in" | "ease-out" | "ease-in-out" }
export interface Interaction {
  id: string;
  /** "press": mientras se mantiene pulsado (solo cambios de estado). */
  trigger: "click" | "hover" | "after" | "press";
  /** Milisegundos (solo trigger "after"). */
  delay: number;
  /** "variant": la instancia cambia de estado (variante) sin salir de la pantalla. */
  action: "navigate" | "back" | "variant";
  /** Id del frame de destino (navigate). */
  target: string | null;
  /** Valores de variante a los que cambia (action "variant"). */
  variant?: Record<string, string>;
  transition: Transition;
}

export type FontWeight = 300 | 400 | 500 | 600 | 700 | 800;

/** Propiedades que una instancia puede sobrescribir en los nodos de su componente. */
export const OVERRIDABLE = [
  "name", "visible", "opacity", "radius", "corners", "shape", "fill", "stroke", "strokeWidth", "effects",
  "text", "fontSize", "fontWeight", "fontFamily", "textAlign", "lineHeight", "letterSpacing", "runs", "underline", ...TYPOGRAPHY_KEYS,
  "w", "h", "sizeW", "sizeH", "assetId", "fit", "styles",
] as const;
export type OverridableKey = (typeof OVERRIDABLE)[number];

export interface UiNode extends Typography {
  id: string;
  name: string;
  type: UiNodeType;
  parentId: string | null;
  /** De abajo hacia arriba (el último se dibuja encima). */
  children: string[];
  x: number; y: number; w: number; h: number;
  sizeW: Sizing; sizeH: Sizing;
  visible: boolean; locked: boolean; opacity: number;
  radius: number;
  /** Radios distintos por esquina (arriba izq., arriba der., abajo der., abajo izq.). Ausente = `radius` en todas. */
  corners?: Corners;
  /** Solo en `rect`: se dibuja como línea, flecha, polígono o estrella. */
  shape?: UiShape;
  fill: Paint | null;
  stroke: Paint | null;
  strokeWidth: number;
  effects: Effect[];
  /** Vínculos a estilos compartidos. */
  styles: { fill?: string; stroke?: string; text?: string; effect?: string };
  constraints: Constraints;
  // frame
  layout: AutoLayout | null;
  clip: boolean;
  grids: LayoutGrid[];
  device?: string;
  // texto (el color del texto es `fill`)
  text: string;
  /** Letras con estilo propio (índices sobre `text`). */
  runs?: import("../types").TextRun[];
  fontFamily: string;
  fontSize: number;
  fontWeight: FontWeight;
  lineHeight: number; // múltiplo del tamaño
  letterSpacing: number;
  textAlign: "left" | "center" | "right";
  underline?: boolean;
  // imagen
  assetId: string | null;
  fit: "cover" | "contain" | "fill";
  // componentes
  /** Este frame es el componente principal. */
  componentId?: string;
  /** Instancia de un componente. */
  instanceOf?: string;
  /** Sobrescrituras por ruta de nodo origen ("a" o "a/b" para anidados). */
  overrides: Record<string, Partial<Pick<UiNode, OverridableKey>>>;
  /** Valores de las propiedades de componente fijados en esta instancia (por id de propiedad). */
  propValues?: Record<string, boolean | string>;
  // prototipo
  interactions: Interaction[];
  /** Frame de inicio del prototipo. */
  flowStart?: boolean;
  /** Fija el modo de variables de este nodo y de todo lo que contiene (anula el modo activo). */
  mode?: string;
  /** Columnas que ocupa en una cuadrícula (1 por defecto). */
  colSpan?: number;
  /** Solo en frames de nivel superior: esta pantalla es la versión de otra (`of`) para anchos desde `minWidth` px (punto de interrupción). */
  responsive?: { of: string; minWidth: number };
}

export interface UiPage { id: string; name: string; roots: string[] }

export interface UiComponent {
  id: string;
  name: string;
  /** Nodo (frame) principal. */
  rootId: string;
  setId?: string;
  /** Valores de variante: { Estado: "Hover", Tamaño: "Grande" } */
  variant?: Record<string, string>;
  /** Propiedades de componente (opcional). */
  props?: ComponentProp[];
  /** Viene de una biblioteca compartida: `lib` es el id de la biblioteca y `key` el id del componente allí. */
  source?: { lib: string; key: string };
}
/** Propiedad expuesta de un componente: controla un nodo interno desde cada instancia (booleana = visible, texto = contenido, swap = componente de una instancia interna). */
export interface ComponentProp {
  id: string; name: string; kind: "bool" | "text" | "swap";
  /** Nodo interno (id real dentro del componente) al que controla. */
  target: string;
  def: boolean | string;
}
export interface UiComponentSet { id: string; name: string; props: Record<string, string[]> }

export interface ColorStyle {
  id: string; name: string;
  /** Valor en el primer modo (el predeterminado). */
  value: Paint;
  /** Valores de los demás modos (por id de modo); si falta, vale `value`. */
  modes?: Record<string, Paint>;
  source?: { kind: "marca"; index: number };
}
/** Modo de variables (por ejemplo Claro / Oscuro). El primero es el predeterminado. */
export interface UiMode { id: string; name: string }
export interface TextStyle {
  id: string; name: string; fontFamily: string; fontSize: number; fontWeight: FontWeight; lineHeight: number; letterSpacing: number;
}
export interface EffectStyle { id: string; name: string; effects: Effect[] }
export type Harmony = "analogous" | "complementary" | "triad" | "split" | "mono";

export interface UiStyles {
  colors: Record<string, ColorStyle>;
  texts: Record<string, TextStyle>;
  effects: Record<string, EffectStyle>;
  /** Modos de los estilos de color (variables). Siempre hay al menos uno. */
  modes: UiMode[];
  /** Modo con el que se ve todo el diseño; un frame puede fijar el suyo con `UiNode.mode`. */
  activeMode: string;
  /** Paleta de Marca de la que provienen los estilos vinculados. */
  brand: { base: string; harmony: Harmony } | null;
}

export interface UiData {
  version: 1;
  pages: UiPage[];
  nodes: Record<string, UiNode>;
  components: Record<string, UiComponent>;
  componentSets: Record<string, UiComponentSet>;
  styles: UiStyles;
  /** Identidad de este proyecto como biblioteca (se crea al publicarla; vuelve a publicarse con el mismo id para actualizar). */
  libraryId?: string;
}
