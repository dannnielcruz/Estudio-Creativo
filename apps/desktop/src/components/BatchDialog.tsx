import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { WATERMARK_POSITIONS, writeWithoutOverwrite, zipFiles } from "@estudio/document";
import { ColorControl } from "../color/ColorControl";
import { withTask } from "../busy";
import {
  batchName, composeOutput, encodeOutput, loadBatchSettings, markBitmap, openSource, saveBatchSettings,
  type BatchExt, type BatchOutput, type BatchSettings, type Source, type Watermark,
} from "../batchExport";
import { androidApp, pickFiles, readFileAsDataURL, runningInTauri, saveFile } from "../platform";
import { isRawFile, RAW_ACCEPT } from "../rawExt";
import { createCanvas, loadImage, renderLayers } from "../render";
import { playMacro, useMacros } from "../search/macros";
import { deleteProject, getRecents } from "../storage";
import { useApp } from "../store";
import { usePhotoDialog } from "../photoOps";
import { Shell } from "./WarpDialogs";

export const useBatch = create<{ open: boolean; show(open: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));

class ActionStopped extends Error {}

/**
 * Abre la foto en un proyecto temporal, repite la acción, devuelve el resultado y borra el proyecto. El que estaba abierto
 * queda como estaba. Se detiene si la acción falla o abre una ventana que habría que contestar en cada foto.
 */
async function withAction(file: File, source: Source, macro: string): Promise<HTMLCanvasElement> {
  const app = useApp.getState;
  // Un RAW entra ya revelado: el proyecto temporal no puede preguntar cómo abrirlo.
  let input = file;
  if (isRawFile(file)) {
    const flat = createCanvas(source.image.width, source.image.height); flat.getContext("2d")!.drawImage(source.image, 0, 0);
    const blob = await new Promise<Blob | null>((done) => flat.toBlob(done, "image/png"));
    if (!blob) throw new ActionStopped("No se pudo preparar la foto.");
    input = new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  }
  app().newProject({ name: file.name.replace(/\.[^.]+$/, ""), width: source.image.width, height: source.image.height, background: null }, "foto");
  const id = app().doc!.id;
  try {
    await app().importImage(input);
    const dialogs = () => document.querySelectorAll('[role="dialog"]').length;
    const before = dialogs();
    const ok = await playMacro(macro);
    await new Promise((r) => setTimeout(r, 80));
    if (dialogs() > before) { usePhotoDialog.getState().open(null); throw new ActionStopped("La acción abre una ventana: para lotes graba solo pasos directos, como voltear, girar o un ajuste automático."); }
    if (!ok || app().doc?.id !== id) throw new ActionStopped("La acción no se pudo aplicar.");
    const d = app().doc!;
    const c = createCanvas(d.width, d.height);
    renderLayers(c.getContext("2d")!, d);
    return c;
  } finally {
    await app().closeTab(id);
    await deleteProject(id).catch(() => undefined);
    useApp.setState({ recents: getRecents() });
  }
}

/** En el escritorio se puede escribir directo en una carpeta; la tablet y el navegador no dan esa opción. */
const canUseFolder = () => runningInTauri() && !androidApp();
/** Tamaño de cada .zip: se arma entero en memoria, así que un lote grande sale en varios. */
const zipLimit = () => (androidApp() ? 250 : 600) * 1024 * 1024;

async function pickFolder(): Promise<((name: string, bytes: Uint8Array) => Promise<void>) | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  const dir = await open({ directory: true, title: "Carpeta donde guardar las fotos" });
  // `createNew`: si ya existe, falla en lugar de reemplazarlo (también protege los originales).
  return typeof dir === "string" ? (name, bytes) => writeFile(`${dir}/${name}`, bytes, { createNew: true }) : null;
}

async function saveGroup(group: BatchOutput[], ext: string, part: number): Promise<boolean> {
  if (group.length === 1 && !part) return saveFile({ blob: group[0].blob, defaultName: group[0].name, filterName: ext.toUpperCase(), extensions: [group[0].name.split(".").pop()!] });
  const zip = zipFiles(await Promise.all(group.map(async (o) => ({ path: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) }))));
  return saveFile({ blob: new Blob([zip as BlobPart], { type: "application/zip" }), defaultName: part ? `fotos-${part}.zip` : "fotos.zip", filterName: "ZIP", extensions: ["zip"] });
}

/** Convertir, marcar, redimensionar y aplicar una acción a varias fotos de una vez. No toca el proyecto abierto ni los originales. */
export function BatchDialog() {
  return useBatch((s) => s.open) ? <Body /> : null;
}

function Body() {
  const [files, setFiles] = useState<File[]>([]);
  const [s, setS] = useState<BatchSettings>(loadBatchSettings);
  const [folder, setFolder] = useState(canUseFolder);
  const [done, setDone] = useState<number | null>(null);
  const [macro, setMacro] = useState("");
  const macros = useMacros((m) => m.macros);
  const cancelled = useRef(false);
  const close = () => { cancelled.current = true; useBatch.getState().show(false); };
  const put = (p: Partial<BatchSettings>) => setS((v) => ({ ...v, ...p }));
  const mark = (p: Partial<Watermark>) => setS((v) => ({ ...v, mark: { ...v.mark, ...p } }));

  const run = async () => {
    if (!files.length || done !== null) return;
    cancelled.current = false;
    saveBatchSettings(s);
    const write = folder ? await pickFolder() : null;
    if (folder && !write) return;
    setDone(0);
    const taken = new Set<string>();
    const stamp = await markBitmap(s.mark);
    let group: BatchOutput[] = [], size = 0, parts = 0, saved = 0, failed = 0, metaLost = 0, stopped = false;
    try {
      await withTask("un lote de fotos", async () => {
        for (let i = 0; i < files.length && !cancelled.current && !stopped; i++) {
          const source = await openSource(files[i], s.camera || s.template.includes("{fecha}"));
          let out: Awaited<ReturnType<typeof encodeOutput>> = null;
          if (source) {
            try {
              const base = macro ? await withAction(files[i], source, macro) : source.image;
              out = await encodeOutput(composeOutput(base, base.width, base.height, s.max, s.ext, s.mark, stamp), s, source.exif);
            } finally { source.close(); }
          }
          if (!out) { failed++; setDone(i + 1); continue; }
          if (out.metaLost) metaLost++;
          const name = batchName(taken, s, files[i], i, files.length, source!.exif, out.ext);
          if (write) { await writeWithoutOverwrite(name, new Uint8Array(await out.blob.arrayBuffer()), write); saved++; }
          else {
            if (group.length && size + out.blob.size > zipLimit()) {
              if (await saveGroup(group, s.ext, ++parts)) saved += group.length; else stopped = true;
              group = []; size = 0;
            }
            group.push({ name, blob: out.blob }); size += out.blob.size;
          }
          setDone(i + 1);
        }
        if (group.length && !stopped && !cancelled.current && await saveGroup(group, s.ext, parts ? parts + 1 : 0)) saved += group.length;
      });
    } catch (e) {
      setDone(null);
      const kept = saved ? ` ${saved} ya quedaron guardadas.` : "";
      useApp.getState().toast(((e as Error).message || String(e)) + kept, "error");
      return;
    }
    setDone(null);
    const skipped = failed ? ` ${failed} no se pudieron abrir.` : "";
    const lost = metaLost ? ` ${metaLost} salieron sin datos de cámara (no caben en ese formato).` : "";
    if (!saved && failed === files.length) useApp.getState().toast("No se pudo abrir ninguna de las fotos.", "error");
    else if (saved) { useApp.getState().toast(`${saved === 1 ? "1 foto convertida" : `${saved} fotos convertidas`}.${skipped}${lost}`); if (!cancelled.current) useBatch.getState().show(false); }
  };

  const m = s.mark;
  return (
    <Shell title="Exportar fotos por lotes" id="batch-title" onCancel={close} onOk={() => void run()} okLabel="Exportar">
      <div className="photo-fields">
        <div className="row">
          <button className="btn sm" data-testid="batch-pick" onClick={async () => { const f = await pickFiles(`image/*,${RAW_ACCEPT}`, true); if (f.length) setFiles(f); }}>Elegir fotos…</button>
          <span data-testid="batch-count">{done !== null ? `Convirtiendo ${done} de ${files.length}…` : files.length === 1 ? "1 foto" : `${files.length} fotos`}</span>
        </div>
        <label className="opt">Acción
          <select data-testid="batch-action" value={macro} onChange={(e) => setMacro(e.target.value)} disabled={!macros.length}>
            <option value="">{macros.length ? "Ninguna" : "Ninguna (graba una con «Grabar una acción»)"}</option>
            {macros.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="opt">Lado mayor
          <select data-testid="batch-max" value={s.max} onChange={(e) => put({ max: +e.target.value })}>
            <option value={0}>Sin cambiar</option>
            {[4096, 2048, 1600, 1080, 720].map((n) => <option key={n} value={n}>{n} px</option>)}
          </select>
        </label>
        <label className="opt">Formato
          <select data-testid="batch-format" value={s.ext} onChange={(e) => put({ ext: e.target.value as BatchExt })}>
            <option value="jpg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option>
          </select>
        </label>
        {s.ext !== "png" && <label className="opt">Calidad ({s.quality} %)<input type="range" data-testid="batch-quality" min={40} max={100} value={s.quality} onChange={(e) => put({ quality: +e.target.value })} /></label>}
        <label className="opt">Nombre de salida
          <input type="text" data-testid="batch-template" value={s.template} maxLength={80} onChange={(e) => put({ template: e.target.value })} />
        </label>
        <p className="hint">{"{nombre}"} es el del original, {"{n}"} un número y {"{fecha}"} el día de la toma.</p>

        <label className="opt">Marca de agua
          <select data-testid="mark-kind" value={m.kind} onChange={(e) => mark({ kind: e.target.value as Watermark["kind"] })}>
            <option value="none">Sin marca</option><option value="text">Texto</option><option value="image">Imagen (logo)</option>
          </select>
        </label>
        {m.kind === "text" && <>
          <label className="opt">Texto<input type="text" data-testid="mark-text" value={m.text} maxLength={120} placeholder="© Tu nombre" onChange={(e) => mark({ text: e.target.value })} /></label>
          <div className="opt">Color<ColorControl label="Color de la marca" testid="mark-color" value={m.color} onChange={(c) => mark({ color: c })}><i style={{ background: m.color }} /></ColorControl></div>
        </>}
        {m.kind === "image" && <div className="row">
          <button className="btn sm" data-testid="mark-pick" onClick={async () => { const [f] = await pickFiles("image/png,image/svg+xml,image/webp,image/jpeg"); if (f) mark({ image: await smallMark(f) }); }}>Elegir imagen…</button>
          <span>{m.image ? "Imagen lista" : "Un PNG con fondo transparente queda mejor"}</span>
        </div>}
        {m.kind !== "none" && <>
          <label className="opt">Posición
            <select data-testid="mark-position" value={m.position} onChange={(e) => mark({ position: e.target.value as Watermark["position"] })}>
              {WATERMARK_POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="opt">Tamaño ({m.size} %)<input type="range" data-testid="mark-size" min={5} max={90} value={m.size} onChange={(e) => mark({ size: +e.target.value })} /></label>
          <label className="opt">Opacidad ({m.opacity} %)<input type="range" data-testid="mark-opacity" min={5} max={100} value={m.opacity} onChange={(e) => mark({ opacity: +e.target.value })} /></label>
          <label className="opt">Margen ({m.margin} %)<input type="range" data-testid="mark-margin" min={0} max={15} value={m.margin} onChange={(e) => mark({ margin: +e.target.value })} /></label>
        </>}
        {files.length > 0 && <Preview file={files[0]} settings={s} />}

        <label className="opt-line"><span>Conservar los datos de cámara</span><input type="checkbox" data-testid="batch-camera" checked={s.camera} onChange={(e) => put({ camera: e.target.checked })} /></label>
        {s.camera && <label className="opt-line"><span>Quitar la ubicación</span><input type="checkbox" data-testid="batch-nolocation" checked={s.noLocation} onChange={(e) => put({ noLocation: e.target.checked })} /></label>}
        {canUseFolder() && <label className="opt-line"><span>Guardar en una carpeta (sin reemplazar nada)</span><input type="checkbox" data-testid="batch-folder" checked={folder} onChange={(e) => setFolder(e.target.checked)} /></label>}
        <p className="hint">Los originales no cambian. {folder ? "Si un nombre ya existe, se le añade un número." : "Con varias fotos se guarda un .zip (varios si el lote es muy grande)."}</p>
      </div>
    </Shell>
  );
}

/** El logo se guarda con los ajustes del lote, así que no hace falta más grande que esto. */
async function smallMark(file: File): Promise<string> {
  const img = await loadImage(await readFileAsDataURL(file));
  const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = createCanvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

/** Cómo quedará la primera foto. */
function Preview({ file, settings }: { file: File; settings: BatchSettings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let live = true;
    void openSource(file, false).then((x) => {
      if (!x) return;
      if (live) setSource(composeOutput(x.image, x.image.width, x.image.height, 640, "png", { ...settings.mark, kind: "none" }, null));
      x.close();
    });
    return () => { live = false; };
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    if (!source) return;
    void markBitmap(settings.mark).then((stamp) => {
      const c = ref.current;
      if (!live || !c) return;
      const out = composeOutput(source, source.width, source.height, 0, settings.ext, settings.mark, stamp);
      c.width = out.width; c.height = out.height; c.getContext("2d")!.drawImage(out, 0, 0);
    });
    return () => { live = false; };
  }, [source, settings.mark, settings.ext]);
  return <canvas ref={ref} data-testid="batch-preview" aria-label="Vista previa de la primera foto" style={{ maxWidth: "100%", maxHeight: 220, objectFit: "contain", alignSelf: "center", borderRadius: "var(--r-thumb)" }} />;
}
