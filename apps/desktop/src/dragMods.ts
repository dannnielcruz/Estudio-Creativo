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
