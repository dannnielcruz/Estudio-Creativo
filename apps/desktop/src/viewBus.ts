import { useEffect } from "react";
import { useApp } from "./store";

export type ViewOp = "in" | "out" | "fit" | "actual";
const EVT = "estudio:view";

/** Pide al lienzo del modo activo que acerque, aleje, ajuste a la ventana o muestre al 100 %. */
export const viewCommand = (op: ViewOp) => window.dispatchEvent(new CustomEvent<ViewOp>(EVT, { detail: op }));

/** El lienzo de cada modo atiende los comandos de vista (`fit` es el suyo propio). */
export function useViewCommands(handler: (op: ViewOp) => void) {
  useEffect(() => {
    const h = (e: Event) => handler((e as CustomEvent<ViewOp>).detail);
    window.addEventListener(EVT, h); return () => window.removeEventListener(EVT, h);
  });
}

/** Zoom alrededor del centro de la ventana de dibujo, para lienzos que usan `wsUi[espacio].view`. */
export function zoomAroundCenter(vp: HTMLElement, op: "in" | "out" | "actual", max = 32) {
  const st = useApp.getState(); const v = st.wsUi[st.workspace].view;
  const z = Math.min(max, Math.max(0.02, op === "in" ? v.zoom * 1.25 : op === "out" ? v.zoom / 1.25 : 1)); const k = z / v.zoom;
  const cx = vp.clientWidth / 2, cy = vp.clientHeight / 2;
  st.setView({ zoom: z, panX: cx - (cx - v.panX) * k, panY: cy - (cy - v.panY) * k, fitted: false });
}
