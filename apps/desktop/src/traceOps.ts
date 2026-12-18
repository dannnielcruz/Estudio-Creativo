import { addLayer, boundsOf, newPathLayer, traceImage, transformSubpaths, uid, updateLayer, type Layer, type RasterLayer, type TraceOptions } from "@estudio/document";
import { useApp } from "./store";
import { createCanvas, getBitmap } from "./render";

/** Vectoriza la capa de pintura activa: crea una capa de trazado por color, agrupadas, encima de la original (que se oculta). */
export function vectorizeActive(opt: Partial<TraceOptions>): number {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster" || !l.assetId) { st.toast("Selecciona una capa de pintura con imagen.", "error"); return 0; }
  const src = getBitmap(l.assetId);
  if (!src) { st.toast("La imagen aún no está lista, inténtalo de nuevo.", "info"); return 0; }
  const raster = l as RasterLayer;
  const maxSide = opt.maxSide ?? 900;
  const k = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const c = createCanvas(w, h); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  const res = traceImage(ctx.getImageData(0, 0, w, h).data, w, h, opt);
  c.width = 0;
  if (!res.layers.length) { st.toast("No se encontró nada que vectorizar.", "info"); return 0; }
  const sx = raster.width / w, sy = raster.height / h;
  const groupId = uid("group");
  const paths = res.layers.map((tl, i) => {
    const abs = transformSubpaths(tl.subpaths, [sx, 0, 0, sy, raster.x, raster.y]);
    const b = boundsOf(abs);
    return newPathLayer({
      name: `${raster.name} · vector ${i + 1}`, x: b.x, y: b.y, subpaths: transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]),
      fill: tl.color, stroke: null, strokeWidth: 0, fillRule: "evenodd", groupId,
    });
  });
  st.commit("Vectorizar capa", (d) => {
    let out = updateLayer(d, raster.id, { visible: false } as Partial<Layer>);
    let above: string = raster.id;
    for (const p of paths) { out = addLayer(out, p, above); above = p.id; }
    return out;
  });
  useApp.setState({ activeLayerId: paths[paths.length - 1].id });
  st.toast(`Vectorizado en ${paths.length} capas de color. Edítalas en Vector.`, "info");
  return paths.length;
}
