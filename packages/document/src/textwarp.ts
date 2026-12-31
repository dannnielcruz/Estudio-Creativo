/** Texto deformado: las mismas formas de la envolvente de Vector aplicadas a una capa de texto. */
import { ENVELOPE_PRESETS, warpFunction } from "./envelope";
import { GRID_MAX, regularGrid } from "./meshgrid";
import type { Box, Pt } from "./path";
import type { TextLayer, TextWarp } from "./types";

/** ¿La malla mueve algún punto? Una rejilla regular no deforma nada. */
export const isFlatMesh = (m: NonNullable<TextWarp["mesh"]>): boolean => {
  const r = regularGrid(m.cols, m.rows);
  return m.points.every((p, i) => Math.hypot(p.x - r[i].x, p.y - r[i].y) < 1e-6);
};

export const activeWarp = (l: Pick<TextLayer, "warp" | "pathId">): TextWarp | null => {
  const w = l.warp;
  if (!w || l.pathId) return null;
  return (w.mesh ? !isFlatMesh(w.mesh) : Math.abs(w.bend) >= 0.005) ? w : null;
};

export const textWarpFunction = (w: TextWarp, box: Box): ((p: Pt) => Pt) => warpFunction(w.mesh ? { type: "mesh", ...w.mesh } : { type: "preset", preset: w.preset, bend: w.bend, vertical: w.vertical }, box);

/** Caja que ocupa el texto ya deformado. */
export function warpedBox(w: TextWarp, box: Box): Box {
  const f = textWarpFunction(w, box);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i <= 48; i++) for (let j = 0; j <= 24; j++) {
    const q = f({ x: box.x + (box.width * i) / 48, y: box.y + (box.height * j) / 24 });
    x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function sanitizeTextWarp(raw: unknown): TextWarp | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const preset = ENVELOPE_PRESETS.find((p) => p.id === r.preset)?.id;
  if (!preset || typeof r.bend !== "number" || !Number.isFinite(r.bend)) return undefined;
  const mesh = sanitizeMesh(r.mesh);
  return { preset, bend: Math.max(-1, Math.min(1, r.bend)), vertical: r.vertical === true, ...(mesh ? { mesh } : {}) };
}

function sanitizeMesh(raw: unknown): TextWarp["mesh"] {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const cols = r.cols, rows = r.rows;
  if (typeof cols !== "number" || typeof rows !== "number" || !Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols > GRID_MAX || rows > GRID_MAX) return undefined;
  if (!Array.isArray(r.points) || r.points.length !== (cols + 1) * (rows + 1)) return undefined;
  const points: Pt[] = [];
  for (const p of r.points as { x?: unknown; y?: unknown }[]) {
    if (typeof p?.x !== "number" || typeof p.y !== "number" || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return undefined;
    points.push({ x: Math.max(-1, Math.min(2, p.x)), y: Math.max(-1, Math.min(2, p.y)) });
  }
  return { cols, rows, points };
}
