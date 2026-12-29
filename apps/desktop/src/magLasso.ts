import { create } from "zustand";
import { livewire, type Mask, type MaskMode } from "@estudio/document";
import { currentMask, lassoSelect, setMask } from "./selectionOps";
import { useApp } from "./store";

type Pt = { x: number; y: number };
interface Image { rgba: Uint8ClampedArray; width: number; height: number }

/** Lazo magnético a medias: el camino ya fijado, dónde quedó cada ancla y el tramo que sigue al puntero. */
export const useMagLasso = create<{ path: Pt[]; anchors: number[]; live: Pt[]; base: Mask | null; mode: MaskMode }>(() => ({ path: [], anchors: [], live: [], base: null, mode: "replace" }));

let image: Image | null = null;

export function startMagLasso(canvas: HTMLCanvasElement, p: Pt, mode: MaskMode) {
  image = { rgba: canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height };
  useMagLasso.setState({ path: [p], anchors: [0], live: [], mode, base: mode === "replace" ? null : currentMask() });
  if (mode === "replace") useApp.getState().setSelection(null);
}

const trace = (to: Pt) => {
  const { path } = useMagLasso.getState();
  return image && path.length ? livewire(image.rgba, image.width, image.height, path[path.length - 1], to) : [];
};

/** El puntero se movió: recalcula el tramo y, si ya es largo, fija su primera parte como ancla (como en Photoshop). */
export function hoverMagLasso(p: Pt, zoom: number) {
  if (!useMagLasso.getState().path.length) return;
  const live = trace(p);
  const step = Math.min(160, Math.max(24, 60 / zoom));
  if (live.length > step * 1.5) {
    const fixed = live.slice(0, Math.floor(live.length - step / 2));
    useMagLasso.setState((s) => ({ path: [...s.path, ...fixed], anchors: [...s.anchors, s.path.length + fixed.length - 1], live: live.slice(fixed.length) }));
  } else useMagLasso.setState({ live });
}

/** Clic: fija un ancla en el puntero. */
export function anchorMagLasso(p: Pt) {
  const live = trace(p);
  if (live.length) useMagLasso.setState((s) => ({ path: [...s.path, ...live], anchors: [...s.anchors, s.path.length + live.length - 1], live: [] }));
}

export function dropMagAnchor() {
  useMagLasso.setState((s) => {
    const anchors = s.anchors.slice(0, -1);
    return anchors.length ? { anchors, path: s.path.slice(0, anchors[anchors.length - 1] + 1), live: [] } : { anchors, path: [], live: [] };
  });
}

export const cancelMagLasso = () => { image = null; useMagLasso.setState({ path: [], anchors: [], live: [], base: null, mode: "replace" }); };

/** Cierra volviendo al primer punto por los bordes y lo convierte en selección. */
export function closeMagLasso() {
  const { path, base, mode } = useMagLasso.getState();
  const back = path.length > 2 ? trace(path[0]) : [];
  cancelMagLasso();
  if (path.length + back.length > 2) lassoSelect(base, [...path, ...back], mode);
  else if (mode === "replace") setMask(null);
}
