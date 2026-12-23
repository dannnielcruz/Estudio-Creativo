import type { Layer, StudioDocument } from "@estudio/document";
import type { StepCtx } from "./types";

export const layersOf = (d: StudioDocument, kind?: Layer["kind"]) => d.layers.filter((l) => !kind || l.kind === kind);
export const count = (d: StudioDocument, kind?: Layer["kind"]) => layersOf(d, kind).length;
/** Se añadió al menos una capa (de ese tipo) desde que empezó el paso. */
export const added = (kind?: Layer["kind"]) => (c: StepCtx) => count(c.doc, kind) > count(c.base, kind);
export const toolIs =
  (...ids: string[]) =>
  (c: StepCtx) =>
    ids.includes(c.tool);
export const active = (c: StepCtx) => c.doc.layers.find((l) => l.id === c.app.activeLayerId) ?? null;
/** Alguna capa cambió de la forma que dice `pred` respecto al inicio del paso. */
export const changed = (pred: (now: Layer, was: Layer) => boolean) => (c: StepCtx) =>
  c.doc.layers.some((l) => {
    const w = c.base.layers.find((x) => x.id === l.id);
    return !!w && w !== l && pred(l, w);
  });
/** El alumno dio al menos `n` trazos de pincel desde que empezó el paso. */
export const strokes = (n: number) => (c: StepCtx) =>
  c.app.histLabels.slice(c.baseHist + 1, c.app.histIndex + 1).filter((l) => l === "Pincel").length >= n;
export const J = (v: unknown) => JSON.stringify(v);
