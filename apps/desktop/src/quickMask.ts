import { create } from "zustand";
import { maskIsEmpty, trimMask } from "@estudio/document";
import { currentMask, maskCanvas, setMask } from "./selectionOps";
import { createCanvas } from "./render";
import { useApp } from "./store";

/** Máscara rápida: la selección se pinta. `cover` guarda en su transparencia lo seleccionado, del tamaño del documento. */
export const useQuickMask = create<{ cover: HTMLCanvasElement | null; version: number; undo: ImageData[] }>(() => ({ cover: null, version: 0, undo: [] }));

export function enterQuickMask() {
  const st = useApp.getState(); const d = st.doc; if (!d || useQuickMask.getState().cover) return;
  const cover = createCanvas(d.width, d.height); const ctx = cover.getContext("2d", { willReadFrequently: true })!;
  const m = currentMask();
  if (m) ctx.drawImage(maskCanvas(m), m.x, m.y);
  else ctx.fillRect(0, 0, d.width, d.height); // Sin selección, todo está disponible: nada en rojo.
  if (st.wsUi[st.workspace].tool !== "eraser") st.setTool("brush");
  useQuickMask.setState({ cover, version: 0, undo: [] });
}

/** Sale de la máscara rápida; `apply` convierte lo pintado en selección. */
export function exitQuickMask(apply = true) {
  const { cover } = useQuickMask.getState(); if (!cover) return;
  useQuickMask.setState({ cover: null, version: 0, undo: [] });
  const d = useApp.getState().doc;
  if (!apply || !d || d.width !== cover.width || d.height !== cover.height) return;
  const img = cover.getContext("2d")!.getImageData(0, 0, cover.width, cover.height).data;
  const data = new Uint8ClampedArray(cover.width * cover.height);
  let full = true;
  for (let i = 0; i < data.length; i++) { data[i] = img[i * 4 + 3]; if (data[i] !== 255) full = false; }
  if (full) { setMask(null); return; }
  const m = trimMask({ x: 0, y: 0, width: cover.width, height: cover.height, data });
  setMask(m);
  if (maskIsEmpty(m)) useApp.getState().toast("No quedó nada seleccionado.", "info");
}

export const toggleQuickMask = () => (useQuickMask.getState().cover ? exitQuickMask() : enterQuickMask());

export function undoQuickStroke() {
  const { cover, undo, version } = useQuickMask.getState(); const last = undo[undo.length - 1];
  if (!cover || !last) return;
  cover.getContext("2d")!.putImageData(last, 0, 0);
  useQuickMask.setState({ undo: undo.slice(0, -1), version: version + 1 });
}
