import { useState } from "react";
import { create } from "zustand";
import { zipFiles } from "@estudio/document";
import { pickFiles, readFileAsDataURL, saveFile } from "../platform";
import { createCanvas, loadImage, renderLayers } from "../render";
import { playMacro, useMacros } from "../search/macros";
import { deleteProject, getRecents } from "../storage";
import { useApp } from "../store";
import { usePhotoDialog } from "../photoOps";
import { Shell } from "./WarpDialogs";

export const useBatch = create<{ open: boolean; show(open: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));

const FORMATS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
type Ext = keyof typeof FORMATS;

/** Reduce la imagen para que su lado mayor no pase de `max` (0 = sin cambiar) y la guarda en `ext`. */
function encode(src: CanvasImageSource, w: number, h: number, max: number, ext: Ext, quality: number): Promise<Blob | null> {
  const k = max > 0 ? Math.min(1, max / Math.max(w, h)) : 1;
  const c = createCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const ctx = c.getContext("2d")!;
  if (ext === "jpg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((done) => c.toBlob(done, FORMATS[ext], quality));
}

async function convert(file: File, max: number, ext: Ext, quality: number): Promise<Blob | null> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) return null;
  const out = await encode(bmp, bmp.width, bmp.height, max, ext, quality);
  bmp.close();
  return out;
}

class ActionStopped extends Error {}

/**
 * Abre la foto en un proyecto temporal, repite la acción, la convierte y borra el proyecto. El que estaba abierto
 * queda como estaba. Se detiene si la acción falla o abre una ventana que habría que contestar en cada foto.
 */
async function convertWithAction(file: File, macro: string, max: number, ext: Ext, quality: number): Promise<Blob | null> {
  const img = await readFileAsDataURL(file).then(loadImage).catch(() => null);
  if (!img) return null;
  const app = useApp.getState;
  app().newProject({ name: file.name.replace(/\.[^.]+$/, ""), width: img.naturalWidth, height: img.naturalHeight, background: null }, "foto");
  const id = app().doc!.id;
  try {
    await app().importImage(file);
    const dialogs = () => document.querySelectorAll('[role="dialog"]').length;
    const before = dialogs();
    const ok = await playMacro(macro);
    await new Promise((r) => setTimeout(r, 80));
    if (dialogs() > before) { usePhotoDialog.getState().open(null); throw new ActionStopped("La acción abre una ventana: para lotes graba solo pasos directos, como voltear, girar o un ajuste automático."); }
    if (!ok || app().doc?.id !== id) throw new ActionStopped("La acción no se pudo aplicar.");
    const d = app().doc!;
    const c = createCanvas(d.width, d.height);
    renderLayers(c.getContext("2d")!, d);
    return await encode(c, d.width, d.height, max, ext, quality);
  } finally {
    await app().closeTab(id);
    await deleteProject(id).catch(() => undefined);
    useApp.setState({ recents: getRecents() });
  }
}

/** Nombre sin repetir dentro del lote: `foto.jpg`, `foto-2.jpg`… */
function unique(taken: Set<string>, base: string, ext: string) {
  let name = `${base}.${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}.${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

/** Convertir, redimensionar y aplicar una acción a varias fotos de una vez. No toca el proyecto abierto ni los originales. */
export function BatchDialog() {
  return useBatch((s) => s.open) ? <Body /> : null;
}

function Body() {
  const [files, setFiles] = useState<File[]>([]);
  const [max, setMax] = useState(2048);
  const [ext, setExt] = useState<Ext>("jpg");
  const [quality, setQuality] = useState(85);
  const [done, setDone] = useState<number | null>(null);
  const [macro, setMacro] = useState("");
  const macros = useMacros((m) => m.macros);
  const close = () => useBatch.getState().show(false);

  const run = async () => {
    if (!files.length || done !== null) return;
    setDone(0);
    const out: { name: string; blob: Blob }[] = [];
    const taken = new Set<string>();
    let failed = 0;
    for (const f of files) {
      let blob: Blob | null;
      try { blob = macro ? await convertWithAction(f, macro, max, ext, quality / 100) : await convert(f, max, ext, quality / 100); }
      catch (e) { setDone(null); useApp.getState().toast((e as Error).message, "error"); return; }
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
        <label className="opt">Acción
          <select data-testid="batch-action" value={macro} onChange={(e) => setMacro(e.target.value)} disabled={!macros.length}>
            <option value="">{macros.length ? "Ninguna" : "Ninguna (graba una con «Grabar una acción»)"}</option>
            {macros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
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
