/**
 * Color de las letras seleccionadas. Cualquier control de color de la app pregunta aquí si hay letras elegidas
 * (escribiendo sobre el lienzo o en un cuadro de texto) y, si las hay, cambia solo esas.
 */
import { create } from "zustand";
import { rangeStyle } from "@estudio/document";
import { useApp } from "./store";
import { endTextPatch, patchText, useTextEdit } from "./textOps";

export interface TextColorTarget {
  /** Capa, clip o nodo al que pertenece el texto. */
  id: string;
  /** Color de las letras elegidas. */
  color: string;
  /** `live` = arrastre en curso; se cierra con `end`. */
  set(color: string, live?: boolean): void;
  end(): void;
}

/** Selección en un cuadro de texto de un panel o en la escritura de UI/Web. */
export const useTextSelection = create<{ target: TextColorTarget | null }>(() => ({ target: null }));

function canvasTarget(): TextColorTarget | null {
  const { id, sel } = useTextEdit.getState();
  if (!id || sel.end <= sel.start) return null;
  const l = useApp.getState().doc?.layers.find((x) => x.id === id);
  if (!l || l.kind !== "text") return null;
  // `patchText` reparte: parte del texto va a esas letras; todo seleccionado cambia el color de la capa.
  return { id, color: rangeStyle(l, sel.start, sel.end).color ?? l.color, set: (color, live) => patchText(id, { color }, "Color de texto", live), end: () => endTextPatch(id, "Color de texto") };
}

/** Las letras elegidas ahora mismo; con `id`, solo si son de esa capa. */
export function textColorTarget(id?: string): TextColorTarget | null {
  const t = canvasTarget() ?? useTextSelection.getState().target;
  return t && (id === undefined || t.id === id) ? t : null;
}

/** Igual que `textColorTarget`, y además repinta el control cuando cambia la selección o su color. */
export function useTextColorTarget(id?: string): TextColorTarget | null {
  useTextEdit((s) => s.id);
  useTextEdit((s) => s.sel);
  useApp((s) => s.doc);
  useTextSelection((s) => s.target);
  return textColorTarget(id);
}

export const NOT_PER_LETTER = "Con letras seleccionadas solo se puede usar un color sólido. El degradado y el borde no cambian el texto.";

let warned = 0;
/** El mismo aviso, como mucho una vez cada pocos segundos (un arrastre lo pediría en cada fotograma). */
export function toastOnce(text: string) {
  if (Date.now() - warned < 4000) return;
  warned = Date.now();
  useApp.getState().toast(text, "info");
}
