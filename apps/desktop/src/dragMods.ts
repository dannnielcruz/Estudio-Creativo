/** Modificadores de arrastre comunes (Photoshop, Illustrator, Figma): Mayús restringe, Alt/Opción o Ctrl/⌘ dibuja desde el centro. */
export interface Mods { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }

/** Al crear formas: desde el centro con Alt/Opción o con Ctrl/⌘. */
export const fromCenter = (e: Mods) => e.altKey || e.ctrlKey || e.metaKey;

/** Mover con Mayús: solo en múltiplos de 45° (horizontal, vertical o diagonal). */
export function snap45(dx: number, dy: number): [number, number] {
  const len = Math.hypot(dx, dy); if (len === 0) return [0, 0];
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a) * len * 1e6) / 1e6, Math.round(Math.sin(a) * len * 1e6) / 1e6];
}

/** Caja entre el punto inicial y el actual: Mayús la hace cuadrada y `center` la abre desde el punto inicial hacia ambos lados. */
export function dragBox(s: { x: number; y: number }, p: { x: number; y: number }, shift: boolean, center: boolean) {
  let dx = p.x - s.x, dy = p.y - s.y;
  if (shift) { const k = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * k; dy = Math.sign(dy || 1) * k; }
  return center ? { x0: s.x - dx, y0: s.y - dy, x1: s.x + dx, y1: s.y + dy } : { x0: s.x, y0: s.y, x1: s.x + dx, y1: s.y + dy };
}

// Durante un arrastre del sistema (HTML5) algunos navegadores no informan de Alt/Ctrl/⌘ al soltar: se recuerda el estado del teclado.
const held = { alt: false, ctrl: false, meta: false };
if (typeof window !== "undefined" && window.addEventListener) {
  const sync = (e: KeyboardEvent) => { held.alt = e.altKey; held.ctrl = e.ctrlKey; held.meta = e.metaKey; };
  window.addEventListener("keydown", sync, true); window.addEventListener("keyup", sync, true);
  window.addEventListener("blur", () => { held.alt = held.ctrl = held.meta = false; });
}
/** ¿Se pidió copiar al soltar? (Ctrl/⌘ o Alt, en el evento o en el teclado). */
export const copyOnDrop = (e: Mods) => e.altKey || e.ctrlKey || e.metaKey || held.alt || held.ctrl || held.meta;
