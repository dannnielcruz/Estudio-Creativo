/** Movimiento reducido: lo pide el sistema o el interruptor de Apariencia. `<html data-motion>` es la marca que usa el CSS. */
const QUERY = "(prefers-reduced-motion: reduce)";
const media = () => (typeof matchMedia === "function" ? matchMedia(QUERY) : null);
let own = false;

function mark() {
  if (typeof document !== "undefined") document.documentElement.dataset.motion = own || media()?.matches ? "reduced" : "full";
}

/** Guarda la preferencia propia (la persiste appearanceStore) y marca el documento. */
export function setOwnReducedMotion(value: boolean) {
  own = value;
  mark();
}

export const reducedMotion = () => own || !!media()?.matches;

media()?.addEventListener?.("change", mark);
