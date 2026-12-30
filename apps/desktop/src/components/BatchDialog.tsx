import { useState } from "react";
import { create } from "zustand";
import { zipFiles } from "@estudio/document";
import { pickFiles, saveFile } from "../platform";
import { createCanvas } from "../render";
import { useApp } from "../store";
import { Shell } from "./WarpDialogs";

export const useBatch = create<{ open: boolean; show(open: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));

const FORMATS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
type Ext = keyof typeof FORMATS;

/** Convierte una foto: la reduce para que su lado mayor no pase de `max` (0 = sin cambiar) y la guarda en `ext`. */
async function convert(file: File, max: number, ext: Ext, quality: number): Promise<Blob | null> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) return null;
  const k = max > 0 ? Math.min(1, max / Math.max(bmp.width, bmp.height)) : 1;
  const c = createCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  const ctx = c.getContext("2d")!;
  if (ext === "jpg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise((done) => c.toBlob(done, FORMATS[ext], quality));
}

/** Nombre sin repetir dentro del lote: `foto.jpg`, `foto-2.jpg`… */
function unique(taken: Set<string>, base: string, ext: string) {
  let name = `${base}.${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}.${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

/** Convertir y redimensionar varias fotos de una vez. No toca el proyecto abierto ni los originales. */
export function BatchDialog() {
  return useBatch((s) => s.open) ? <Body /> : null;
}

function Body() {
  const [files, setFiles] = useState<File[]>([]);
  const [max, setMax] = useState(2048);
  const [ext, setExt] = useState<Ext>("jpg");
  const [quality, setQuality] = useState(85);
  const [done, setDone] = useState<number | null>(null);
  const close = () => useBatch.getState().show(false);

  const run = async () => {
    if (!files.length || done !== null) return;
    setDone(0);
    const out: { name: string; blob: Blob }[] = [];
    const taken = new Set<string>();
    let failed = 0;
    for (const f of files) {
      const blob = await convert(f, max, ext, quality / 100);
      // Si el equipo no sabe escribir ese formato, el navegador entrega PNG: la extensión sigue al contenido.
      const real = blob?.type === "image/png" ? "png" : ext;
      if (blob) out.push({ name: unique(taken, f.name.replace(/\.[^.]+$/, "") || "foto", real), blob });
      else failed++;
      setDone(out.length + failed);
    }
    let saved = false;
    if (out.length === 1) saved = await saveFile({ blob: out[0].blob, defaultName: out[0].name, filterName: ext.toUpperCase(), extensions: [out[0].name.split(".").pop()!] });
    else if (out.length) {
      const zip = zipFiles(await Promise.all(out.map(async (o) => ({ path: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) }))));
      saved = await saveFile({ blob: new Blob([zip as BlobPart], { type: "application/zip" }), defaultName: "fotos.zip", filterName: "ZIP", extensions: ["zip"] });
    }
    setDone(null);
    const skipped = failed ? ` ${failed} no se pudieron abrir.` : "";
    if (!out.length) useApp.getState().toast("No se pudo abrir ninguna de las fotos.", "error");
    else if (saved) { useApp.getState().toast(`${out.length === 1 ? "1 foto convertida" : `${out.length} fotos convertidas`}.${skipped}`); close(); }
  };

  return (
    <Shell title="Convertir fotos por lotes" id="batch-title" onCancel={close} onOk={() => void run()}>
      <div className="photo-fields">
        <div className="row">
          <button className="btn sm" data-testid="batch-pick" onClick={async () => { const f = await pickFiles("image/*", true); if (f.length) setFiles(f); }}>Elegir fotos…</button>
          <span data-testid="batch-count">{done !== null ? `Convirtiendo ${done} de ${files.length}…` : files.length === 1 ? "1 foto" : `${files.length} fotos`}</span>
        </div>
        <label className="opt">Lado mayor
          <select data-testid="batch-max" value={max} onChange={(e) => setMax(+e.target.value)}>
            <option value={0}>Sin cambiar</option>
            {[4096, 2048, 1600, 1080, 720].map((n) => <option key={n} value={n}>{n} px</option>)}
          </select>
        </label>
        <label className="opt">Formato
          <select data-testid="batch-format" value={ext} onChange={(e) => setExt(e.target.value as Ext)}>
            <option value="jpg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option>
          </select>
        </label>
        {ext !== "png" && <label className="opt">Calidad ({quality} %)<input type="range" data-testid="batch-quality" min={40} max={100} value={quality} onChange={(e) => setQuality(+e.target.value)} /></label>}
        <p className="hint">Los originales no cambian. Con varias fotos se guarda un solo .zip.</p>
      </div>
    </Shell>
  );
}
