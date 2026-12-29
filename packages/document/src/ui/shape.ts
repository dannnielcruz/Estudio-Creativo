/** Formas de UI que un rectángulo no cubre (línea, flecha, polígono, estrella) y esquinas con radios distintos. */
export type UiShapeKind = "line" | "arrow" | "polygon" | "star";
export interface UiShape {
  kind: UiShapeKind;
  /** polygon: lados; star: puntas. */
  sides?: number;
  /** star: radio interior (0..1). line y arrow: grosor en px. */
  ratio?: number;
  /** line y arrow: apunta hacia la izquierda (o hacia arriba). */
  reverse?: boolean;
}
export const SHAPE_KINDS: UiShapeKind[] = ["line", "arrow", "polygon", "star"];
export const UI_SHAPE_NAMES: Record<UiShapeKind, string> = { line: "Línea", arrow: "Flecha", polygon: "Polígono", star: "Estrella" };
export const defaultShape = (kind: UiShapeKind): UiShape =>
  kind === "polygon" ? { kind, sides: 3 } : kind === "star" ? { kind, sides: 5, ratio: 0.45 } : { kind, ratio: 4 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));

/** Contorno de la forma dentro de una caja w × h, en px. */
export function shapePoints(s: UiShape, w: number, h: number): [number, number][] {
  if (s.kind === "polygon" || s.kind === "star") {
    const n = Math.round(clamp(s.sides ?? (s.kind === "star" ? 5 : 3), 3, 60));
    const inner = clamp(s.ratio ?? 0.45, 0.05, 1);
    const total = s.kind === "star" ? n * 2 : n;
    const raw = Array.from({ length: total }, (_, i): [number, number] => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / total, r = s.kind === "star" && i % 2 ? inner : 1;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    // Se ajusta a la caja, como en Figma: la figura toca sus cuatro lados.
    const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), sx = w / (Math.max(...xs) - x0), sy = h / (Math.max(...ys) - y0);
    return raw.map(([x, y]) => [(x - x0) * sx, (y - y0) * sy]);
  }
  // Línea y flecha: se trazan a lo largo del lado mayor, centradas en el otro.
  const vertical = h > w;
  const len = vertical ? h : w, mid = (vertical ? w : h) / 2;
  const t = clamp(s.ratio ?? 4, 1, 200) / 2;
  const head = s.kind === "arrow" ? Math.min(len, t * 8) : 0, wing = t * 4;
  let pts: [number, number][] = head
    ? [[0, mid - t], [len - head, mid - t], [len - head, mid - wing], [len, mid], [len - head, mid + wing], [len - head, mid + t], [0, mid + t]]
    : [[0, mid - t], [len, mid - t], [len, mid + t], [0, mid + t]];
  if (s.reverse) pts = pts.map(([x, y]) => [len - x, y]);
  return vertical ? pts.map(([x, y]) => [y, x]) : pts;
}

export type Corners = [number, number, number, number];

/** Radios efectivos (arriba izq., arriba der., abajo der., abajo izq.), sin pasar de media caja. */
export function cornerRadii(n: { radius: number; corners?: Corners }, w: number, h: number): Corners {
  const max = Math.min(w, h) / 2;
  return (n.corners ?? [n.radius, n.radius, n.radius, n.radius]).map((r) => clamp(r, 0, max)) as Corners;
}

/** Trazado SVG de un rectángulo con un radio por esquina. */
export function roundRectD(w: number, h: number, [tl, tr, br, bl]: Corners): string {
  const f = (v: number) => Math.round(v * 100) / 100;
  const arc = (r: number, x: number, y: number) => (r ? `A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}` : `L${f(x)} ${f(y)}`);
  return `M${f(tl)} 0H${f(w - tr)}${arc(tr, w, tr)}V${f(h - br)}${arc(br, w - br, h)}H${f(bl)}${arc(bl, 0, h - bl)}V${f(tl)}${arc(tl, tl, 0)}Z`;
}
