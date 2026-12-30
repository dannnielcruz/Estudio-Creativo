/** Texto deformado: las mismas formas de la envolvente de Vector aplicadas a una capa de texto. */
import { ENVELOPE_PRESETS, warpFunction } from "./envelope";
import type { Box, Pt } from "./path";
import type { TextLayer, TextWarp } from "./types";

export const activeWarp = (l: Pick<TextLayer, "warp" | "pathId">): TextWarp | null => (l.warp && !l.pathId && Math.abs(l.warp.bend) >= 0.005 ? l.warp : null);

export const textWarpFunction = (w: TextWarp, box: Box): ((p: Pt) => Pt) => warpFunction({ type: "preset", ...w }, box);

/** Caja que ocupa el texto ya deformado. */
export function warpedBox(w: TextWarp, box: Box): Box {
  const f = textWarpFunction(w, box);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 8; j++) {
    const q = f({ x: box.x + (box.width * i) / 24, y: box.y + (box.height * j) / 8 });
    x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function sanitizeTextWarp(raw: unknown): TextWarp | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const preset = ENVELOPE_PRESETS.find((p) => p.id === r.preset)?.id;
  if (!preset || typeof r.bend !== "number" || !Number.isFinite(r.bend)) return undefined;
  return { preset, bend: Math.max(-1, Math.min(1, r.bend)), vertical: r.vertical === true };
}
