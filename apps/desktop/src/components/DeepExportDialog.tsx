import { useState } from "react";
import { create } from "zustand";
import { normalizeAdjustments, safeName, type RasterLayer, type StudioDocument } from "@estudio/document";
import { withTask } from "../busy";
import { deepJob, hasDeep, lendDeep, pngBytes, registerDeep, returnDeep } from "../deepStore";
import type { Exported } from "../deep.worker";
import { saveFile } from "../platform";
import { useApp } from "../store";
import { Shell } from "./WarpDialogs";

export const useDeepExport = create<{ layerId: string | null; show(layerId: string | null): void }>((set) => ({ layerId: null, show: (layerId) => set({ layerId }) }));

/** La foto de 16 bits sobre la que actuar: la activa o la de más arriba. */
export function deepLayer(): RasterLayer | undefined {
  const s = useApp.getState();
  const photos = (s.doc?.layers ?? []).filter((l): l is RasterLayer => l.kind === "raster" && hasDeep(l.assetId));
  return photos.find((l) => l.id === s.activeLayerId) ?? photos.at(-1);
}

export function openDeepExport() {
  const l = deepLayer();
  if (l) useDeepExport.getState().show(l.id);
  else useApp.getState().toast("Esta opción es para fotos de 16 bits: un RAW, un HDR o un panorama.");
}

/** La foto de 16 bits revelada, a la resolución del original. */
async function renderDeep(doc: StudioDocument, l: RasterLayer, format: "tiff" | "png", progress?: (f: number) => void): Promise<Blob> {
  const id = l.assetId!;
  // Si la foto ya está en memoria se presta; si no, el proceso la lee del PNG.
  const deep = lendDeep(id), png = deep ? undefined : await pngBytes(doc.assets[id].src);
  let out: Exported;
  try {
    out = await deepJob<Exported>("export", {
      deep, png, format, docWidth: doc.width, docHeight: doc.height,
      adjustments: l.adjustments && normalizeAdjustments(l.adjustments), local: l.local,
      framing: { x: l.x, y: l.y, width: l.width, height: l.height, rotation: l.rotation },
    }, [(deep ? deep.data : png!).buffer], progress);
  } catch (e) { returnDeep(id); throw e; }
  returnDeep(id, out.deep);
  return new Blob(out.parts as BlobPart[], { type: format === "tiff" ? "image/tiff" : "image/png" });
}

/** Lo mismo que «Exportar en 16 bits», en TIFF, para un agente. */
export async function deepTiff(doc: StudioDocument): Promise<Blob> {
  for (const asset of Object.values(doc.assets)) registerDeep(asset);
  const photos = doc.layers.filter((l): l is RasterLayer => l.kind === "raster" && hasDeep(l.assetId));
  const l = photos.at(-1);
  if (!l) throw new Error("No hay ninguna foto de 16 bits (RAW, HDR o panorama) en el proyecto.");
  return renderDeep(doc, l, "tiff");
}

/** Guarda la foto revelada a 16 bits por canal y a la resolución del original. */
export function DeepExportDialog() {
  return useDeepExport((s) => s.layerId) ? <Body /> : null;
}

function Body() {
  const layerId = useDeepExport((s) => s.layerId)!;
  const [format, setFormat] = useState<"tiff" | "png">("tiff");
  const [progress, setProgress] = useState<number | null>(null);
  const close = () => useDeepExport.getState().show(null);

  const run = async () => {
    const doc = useApp.getState().doc;
    const l = doc?.layers.find((x) => x.id === layerId);
    if (progress !== null || !doc || l?.kind !== "raster" || !l.assetId) return;
    setProgress(0);
    try {
      await withTask("una foto de 16 bits que se está exportando", async () => {
        const blob = await renderDeep(doc, l, format, setProgress);
        const ext = format === "tiff" ? "tif" : "png";
        const saved = await saveFile({ blob, defaultName: `${safeName(l.name)}-16bits.${ext}`, filterName: format === "tiff" ? "TIFF de 16 bits" : "PNG de 16 bits", extensions: [ext] });
        if (saved) { useApp.getState().toast("Foto exportada a 16 bits."); close(); }
      });
    } catch (e) { useApp.getState().toast((e as Error).message, "error"); }
    setProgress(null);
  };

  return (
    <Shell title="Exportar en 16 bits" id="deep-export-title" onCancel={() => { if (progress === null) close(); }} onOk={() => void run()} okLabel="Exportar">
      <div className="photo-fields">
        <label className="opt">Formato
          <select data-testid="deep-format" value={format} disabled={progress !== null} onChange={(e) => setFormat(e.target.value as "tiff" | "png")}>
            <option value="tiff">TIFF (imprenta y retoque)</option><option value="png">PNG (más pequeño)</option>
          </select>
        </label>
        {progress !== null && <p role="status" data-testid="deep-progress">Revelando a tamaño completo… {Math.round(progress * 100)} %</p>}
        <p className="hint">Lleva los ajustes de Revelado, el recorte y el enderezado. No incluye textos ni otras capas: para eso usa Exportar.</p>
      </div>
    </Shell>
  );
}
