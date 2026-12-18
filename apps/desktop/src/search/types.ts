import type { WorkspaceId } from "../workspaces";

/** Un comando del buscador: algo que se puede encontrar y ejecutar desde cualquier espacio. */
export interface Command {
  /** Único y estable (`espacio.accion`). */
  id: string;
  title: string;
  /** Frase corta que explica qué hace; también se busca en ella. */
  hint?: string;
  /** Agrupación visible en los resultados. */
  group: CommandGroup;
  /**
   * Palabras que la gente usaría para pedirlo: sinónimos, paráfrasis y nombres de otras apps,
   * en español e inglés (sin acentos no hace falta: se normaliza). Texto libre separado por espacios o comas.
   */
  keywords?: string;
  /** Espacio al que pertenece; al ejecutarlo se cambia a él si hace falta. */
  space?: WorkspaceId;
  /** Requiere un proyecto abierto. */
  needsDoc?: boolean;
  /** Texto del atajo de teclado, solo informativo. */
  shortcut?: string;
  /** Ícono de `Icon`. */
  icon?: string;
  /** Si devuelve false, el comando no aparece (p. ej. según el estado actual). */
  when?(): boolean;
  run(): unknown;
}

export type CommandGroup = "Espacio" | "Herramienta" | "Archivo" | "Capa" | "Filtro" | "Selección" | "Imagen" | "Edición" | "Vista" | "Color" | "IA" | "Nuevo proyecto" | "Capas del proyecto" | "Proyecto" | "Ajustes";

export interface Hit { cmd: Command; score: number; disabled: boolean }
