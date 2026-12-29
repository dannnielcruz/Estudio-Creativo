import type { RasterLayer } from "@estudio/document";
import { createCanvas, getBitmap } from "./render";
import { historyState, useApp } from "./store";

/** La capa tal como estaba en el paso elegido del historial, colocada sobre su posición de ahora. */
export function historyPast(layer: RasterLayer): HTMLCanvasElement | null {
  const st = useApp.getState();
  const old = historyState(st.options.historyStep)?.layers.find((l) => l.id === layer.id);
  const bitmap = old?.kind === "raster" ? getBitmap(old.assetId) : undefined;
  if (old?.kind !== "raster" || !bitmap) {
    st.toast("La capa no tenía imagen en ese paso. Elige otro en «Pintar desde».", "info");
    return null;
  }
  const out = createCanvas(layer.width, layer.height);
  out.getContext("2d")!.drawImage(bitmap, old.x - layer.x, old.y - layer.y, old.width, old.height);
  return out;
}
