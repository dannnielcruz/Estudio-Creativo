import { exportBitmap, createCanvas } from "./render";
import { saveFile } from "./platform";
import { useApp } from "./store";
import { exportSelectedFrame } from "./uiActions";
import type { StudioDocument } from "@estudio/document";
import { clampQuality, encodeCanvas, type WebFormat } from "./encodeImage";
export type { WebFormat };
import { withDensity } from "./density";

export interface WebExportOptions { format: WebFormat; /** 1..100 */ quality: number; /** 10..400 (%) */ scalePct: number }

export const clampScale = (s: number) => Math.max(10, Math.min(400, Math.round(s) || 100));
/** Tamaño de salida en píxeles (máx. 16384 de lado). */
export function outputSize(w: number, h: number, scalePct: number) {
  const k = clampScale(scalePct) / 100;
  const f = Math.min(1, 16384 / Math.max(w * k, h * k));
  return { w: Math.max(1, Math.round(w * k * f)), h: Math.max(1, Math.round(h * k * f)) };
}

/** Imagen final del documento escalada (JPG sobre blanco). */
export async function renderForWeb(doc: StudioDocument, o: WebExportOptions): Promise<HTMLCanvasElement> {
  const flat = await exportBitmap(doc);
  const { w, h } = outputSize(flat.width, flat.height, o.scalePct);
  const out = createCanvas(w, h); const g = out.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (o.format === "jpg") { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h); }
  g.drawImage(flat, 0, 0, w, h);
  return out;
}

/** Exporta para web con formato, calidad y escala. En UI/Web exporta la pantalla seleccionada. */
export async function exportForWeb(o: WebExportOptions): Promise<void> {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  if (st.workspace === "ui" && doc.ui) { await exportSelectedFrame(o.format, { scale: clampScale(o.scalePct) / 100, quality: o.quality }); return; }
  try {
    // Al escalar, la resolución escala igual: el tamaño impreso no cambia.
    const dpi = doc.setup?.dpi ? (doc.setup.dpi * clampScale(o.scalePct)) / 100 : undefined;
    const blob = await withDensity(await encodeCanvas(await renderForWeb(doc, o), o.format, o.quality), dpi);
    const sc = clampScale(o.scalePct);
    const name = `${doc.name}${sc !== 100 ? `@${sc}%` : ""}`;
    if (await saveFile({ blob, defaultName: `${name}.${o.format}`, filterName: o.format.toUpperCase(), extensions: [o.format] }))
      st.toast(`Exportado como ${o.format.toUpperCase()} (${(blob.size / 1024 < 1024 ? Math.round(blob.size / 1024) + " KB" : (blob.size / 1048576).toFixed(1) + " MB")})`);
  } catch { st.toast("No se pudo exportar.", "error"); }
}
