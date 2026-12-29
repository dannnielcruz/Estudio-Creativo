/** Stickers propios, dibujados por la app (no vienen de ninguna plataforma). */
import { setFont } from "../canvasFont";
type Draw = (c: CanvasRenderingContext2D) => void;
const S = 600;

const poly = (c: CanvasRenderingContext2D, pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const burst = (n: number, r1: number, r2: number): [number, number][] => Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? r2 : r1; return [S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r]; });
function paint(c: CanvasRenderingContext2D, a: string, b: string) {
  const g = c.createLinearGradient(100, 80, 500, 520); g.addColorStop(0, a); g.addColorStop(1, b);
  c.lineJoin = "round"; c.lineWidth = 46; c.strokeStyle = "#fff"; c.stroke(); c.fillStyle = g; c.fill();
}
function label(c: CanvasRenderingContext2D, text: string, size: number, color = "#fff") {
  c.fillStyle = color; setFont(c, `900 ${size}px system-ui, sans-serif`); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, S / 2, S / 2 + 8);
}

export const STICKERS: { id: string; name: string; draw: Draw }[] = [
  { id: "flecha", name: "Flecha", draw: (c) => { poly(c, [[70, 250], [330, 250], [330, 140], [540, 300], [330, 460], [330, 350], [70, 350]]); paint(c, "#ff9a3d", "#ff3d6e"); } },
  { id: "estrella", name: "Estrella", draw: (c) => { poly(c, burst(5, 260, 118)); paint(c, "#ffe36b", "#ff9d2e"); } },
  { id: "corazon", name: "Corazón", draw: (c) => { c.beginPath(); c.moveTo(300, 500); c.bezierCurveTo(40, 340, 60, 110, 200, 110); c.bezierCurveTo(255, 110, 290, 150, 300, 185); c.bezierCurveTo(310, 150, 345, 110, 400, 110); c.bezierCurveTo(540, 110, 560, 340, 300, 500); c.closePath(); paint(c, "#ff6b8b", "#d81b72"); } },
  { id: "nuevo", name: "Nuevo", draw: (c) => { poly(c, burst(14, 270, 215)); paint(c, "#8a5cff", "#3d7bff"); label(c, "NUEVO", 120); } },
  { id: "atencion", name: "Atención", draw: (c) => { c.beginPath(); c.arc(300, 300, 240, 0, Math.PI * 2); paint(c, "#ff5a4f", "#c4123c"); label(c, "!", 320); } },
  { id: "circulo", name: "Círculo a mano", draw: (c) => { c.lineCap = "round"; c.beginPath(); c.ellipse(300, 300, 250, 180, -0.12, 0.35, Math.PI * 2.15); c.lineWidth = 58; c.strokeStyle = "#fff"; c.stroke(); c.lineWidth = 30; c.strokeStyle = "#ff3d6e"; c.stroke(); } },
];

export function stickerCanvas(id: string): HTMLCanvasElement | null {
  const s = STICKERS.find((x) => x.id === id); if (!s) return null;
  const el = Object.assign(document.createElement("canvas"), { width: S, height: S });
  s.draw(el.getContext("2d")!);
  return el;
}

export async function stickerFile(id: string): Promise<File | null> {
  const c = stickerCanvas(id); if (!c) return null;
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  return blob ? new File([blob], `${STICKERS.find((x) => x.id === id)!.name}.png`, { type: "image/png" }) : null;
}
