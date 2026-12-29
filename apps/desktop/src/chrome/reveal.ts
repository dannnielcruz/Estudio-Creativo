import { useEffect, useRef, type RefObject } from "react";
import { groupOf, updateGroup } from "@estudio/document";
import { useApp } from "../store";

/*
 * Al elegir en el lienzo, el listado de capas se coloca donde está la capa elegida.
 * Si la elección sale del propio listado (marcado con `data-layer-list`), no se mueve nada.
 */

/** Dónde fue la última pulsación; null si lo último fue el teclado. */
let pressed: Element | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => { pressed = e.target instanceof Element ? e.target : null; }, true);
  window.addEventListener("keydown", () => { pressed = null; }, true);
}

// Una capa elegida fuera del listado y metida en un grupo cerrado abre su grupo. Va en el store (y no en el panel)
// para que también valga con el panel sin abrir, y antes de que el lienzo empiece a arrastrar.
useApp.subscribe((s, prev) => {
  if (s.activeLayerId === prev.activeLayerId && s.layerSel === prev.layerSel) return;
  // Abrir o cambiar de proyecto no es elegir una capa.
  if (!s.doc || s.doc.id !== prev.doc?.id || pressed?.closest("[data-layer-list]")) return;
  const gid = s.doc.layers.find((l) => l.id === s.activeLayerId)?.groupId;
  if (gid && groupOf(s.doc, gid).collapsed) s.preview((d) => updateGroup(d, gid, { collapsed: false }));
});

/**
 * Deja `row` a la vista desplazando solo lo que haga falta (nunca las cajas sin barra, como hace `scrollIntoView`).
 * El listado la centra; los paneles de fuera (`outer`) se mueven lo mínimo. Si ya se ve, no se toca.
 */
function reveal(row: HTMLElement, outer: boolean) {
  if (row.closest("[inert]")) return; // sección plegada por la persona: se respeta
  let inner = true;
  for (let box = row.parentElement; box; box = box.parentElement) {
    const css = getComputedStyle(box);
    if ((css.overflowY !== "auto" && css.overflowY !== "scroll") || box.scrollHeight <= box.clientHeight) continue;
    const r = row.getBoundingClientRect(), edge = box.getBoundingClientRect().top + box.clientTop;
    const top = edge + (parseFloat(css.scrollPaddingTop) || 0), bottom = edge + box.clientHeight;
    if (r.top < top - 1 || r.bottom > bottom + 1) {
      if (inner) box.scrollTop += (r.top + r.bottom) / 2 - (top + bottom) / 2;
      else box.scrollTop += r.top < top ? r.top - top : r.bottom - bottom;
    }
    if (!outer) return;
    inner = false;
  }
}

/**
 * Para cada listado de capas: `id` es la capa a mostrar (su fila lleva `data-reveal`), `trigger` cambia con cada
 * elección (aunque sea la misma capa) y `shown` cuando aparecen filas que estaban plegadas.
 * Al montar el panel solo se mueve el propio listado, no la columna entera.
 */
export function useReveal(list: RefObject<HTMLElement | null>, id: string | null | undefined, trigger: unknown, shown?: unknown) {
  const mounted = useRef(false);
  useEffect(() => {
    const el = list.current; if (!el) return;
    const outer = mounted.current; mounted.current = true;
    if (!id || (outer && pressed && el.contains(pressed))) return;
    const row = el.querySelector<HTMLElement>(`[data-reveal="${CSS.escape(id)}"]`);
    if (row) reveal(row, outer);
  }, [list, id, trigger, shown]);
}
