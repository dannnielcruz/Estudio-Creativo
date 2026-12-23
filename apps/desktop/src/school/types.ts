import type { StudioDocument } from "@estudio/document";
import type { WorkspaceId } from "../workspaces";
import type { useApp } from "../store";

/** Lo que ve un paso para decidir si el alumno ya lo cumplió. */
export interface StepCtx {
  app: ReturnType<typeof useApp.getState>;
  doc: StudioDocument;
  /** Proyecto en el momento en que empezó el paso (para medir «se añadió…»). */
  base: StudioDocument;
  /** Herramienta activa del espacio actual. */
  tool: string;
  /** Posición del historial al empezar el paso (para contar trazos). */
  baseHist: number;
}

export interface Step {
  id: string;
  /** Instrucción corta, en imperativo. */
  say: string;
  /** Por qué se hace (una frase). */
  why?: string;
  /** Ayuda si se atora. */
  hint: string;
  /** Selector CSS del control a resaltar; varias alternativas separadas por " | " (gana la primera visible). */
  target?: string;
  /** Instrucción y pista para tablet (sin teclado; menús en ☰ y paneles en cajones). */
  sayTouch?: string;
  touch?: string;
  /** Dónde está el control en tablet: el maestro resalta ☰ o la pestaña del cajón si el objetivo no se ve. */
  via?: "menu" | "left" | "right";
  /** Espacio donde debe hacerse; si el alumno está en otro, el maestro lo avisa. */
  space?: WorkspaceId;
  /** No se puede detectar: el alumno confirma con «Listo». */
  manual?: boolean;
  done(c: StepCtx): boolean;
}

export interface Theory {
  title: string;
  body: string[];
  tip?: string;
  /** Diagrama SVG (contenido fijo de la app) que acompaña la explicación. */
  figure?: string;
  /** Figura interactiva de la lección. */
  sim?: "exposure";
  /** Demostración por etapas y errores comunes (clave en demos.ts). */
  demo?: string;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  goal: string;
  space: WorkspaceId;
  theory: Theory[];
  project: { name: string; width: number; height: number; background: string | null };
  /** Prepara el archivo de práctica. */
  setup?(doc: StudioDocument): Promise<StudioDocument> | StudioDocument;
  /** Corre tras abrir el proyecto (p. ej. importar medios de práctica). */
  after?(): Promise<void> | void;
  steps: Step[];
  recap: string[];
}

export interface Course {
  id: string;
  title: string;
  space: WorkspaceId | "general";
  level: "Principiante" | "Intermedio";
  blurb: string;
  lessons: Lesson[];
}
