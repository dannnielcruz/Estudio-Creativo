import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";

/**
 * Encuadra el lienzo de Foto, Dibujo o Revelado sin que la tarjeta del maestro lo tape: deja libre su lado
 * (o la franja de abajo si la pantalla es angosta).
 */
export function fitBesideTeacher() {
  const app = useApp.getState();
  if (!app.doc || !["foto", "revelado", "dibujo"].includes(app.workspace)) return;
  const vp = document.querySelector<HTMLElement>(".viewport");
  const card = document.querySelector<HTMLElement>('[data-testid="teacher"]');
  if (!vp || !card) return;
  const v = vp.getBoundingClientRect(),
    c = card.getBoundingClientRect();
  const left = c.left + c.width / 2 < v.left + v.width / 2;
  const inset = Math.max(0, left ? c.right - v.left : v.right - c.left) + 12;
  const below = v.width - inset < 420;
  const w = below ? v.width : v.width - inset;
  // En tablet la barra flotante de capa ocupa la franja de abajo.
  const reserve = useTouch.getState().isTouch ? 110 : 48;
  const h = below ? Math.max(120, c.top - v.top - 8) : v.height - reserve;
  const zoom = Math.min((w - 48) / app.doc.width, (h - 48) / app.doc.height, 1);
  const x0 = below || !left ? 0 : inset;
  app.setView({ rot: 0, zoom, panX: x0 + (w - app.doc.width * zoom) / 2, panY: (h - app.doc.height * zoom) / 2, fitted: false });
}
