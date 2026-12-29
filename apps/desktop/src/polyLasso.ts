import { create } from "zustand";
import type { Mask, MaskMode } from "@estudio/document";
import { currentMask, lassoSelect, setMask } from "./selectionOps";
import { useApp } from "./store";

type Pt = { x: number; y: number };

/** Lazo poligonal a medias: los vértices puestos, a la espera de cerrar. */
export const usePolyLasso = create<{ pts: Pt[]; base: Mask | null; mode: MaskMode }>(() => ({ pts: [], base: null, mode: "replace" }));

export function addPoint(p: Pt, mode: MaskMode) {
  const s = usePolyLasso.getState();
  if (!s.pts.length) {
    usePolyLasso.setState({ pts: [p], mode, base: mode === "replace" ? null : currentMask() });
    if (mode === "replace") useApp.getState().setSelection(null);
  } else usePolyLasso.setState({ pts: [...s.pts, p] });
}
export const dropLastPoint = () => usePolyLasso.setState((s) => ({ pts: s.pts.slice(0, -1) }));
export const cancelPolyLasso = () => usePolyLasso.setState({ pts: [], base: null, mode: "replace" });

/** Cierra el polígono y lo convierte en selección. Con menos de tres vértices no hay área: se cancela. */
export function closePolyLasso() {
  const { pts, base, mode } = usePolyLasso.getState();
  cancelPolyLasso();
  if (pts.length > 2) lassoSelect(base, pts, mode);
  else if (mode === "replace") setMask(null);
}
