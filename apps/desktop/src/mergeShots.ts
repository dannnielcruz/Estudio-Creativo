/** Prepara las fotos de un HDR o panorama (también RAW) y abre el resultado como foto de 16 bits. */
import { downscaleDeep, newDeep, readExif, type Deep } from "@estudio/document";
import type { Merged } from "./deep.worker";
import { deepJob, putDeep } from "./deepStore";
import { androidApp } from "./platform";
import { isRawFile } from "./rawExt";
import { createCanvas } from "./render";
import { useApp } from "./store";

export type MergeMode = "hdr" | "pano";
/** Topes pensados para 8 GB de memoria y para la tablet. */
export function mergeLimits(mode: MergeMode) {
  const tablet = androidApp();
  return mode === "hdr"
    ? { files: 7, perPhoto: tablet ? 16e6 : 26e6, total: Infinity, output: tablet ? 16e6 : 26e6 }
    : { files: 16, perPhoto: tablet ? 16e6 : 26e6, total: tablet ? 100e6 : 200e6, output: tablet ? 26e6 : 50e6 };
}

/** Focal equivalente a 35 mm que anota la cámara, si la anota. */
async function focal35Of(file: File): Promise<number | null> {
  const t = readExif(new Uint8Array(await file.slice(0, 4 * 1024 * 1024).arrayBuffer()))?.exif.find((x) => x.tag === 0xa405);
  return t && t.data.length >= 2 ? new DataView(t.data.buffer, t.data.byteOffset).getUint16(0, t.data[0] !== 0) || null : null;
}

function fromCanvas(c: HTMLCanvasElement): Deep {
  const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data, d = newDeep(c.width, c.height);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) { d.data[j] = px[i] * 257; d.data[j + 1] = px[i + 1] * 257; d.data[j + 2] = px[i + 2] * 257; }
  return d;
}

export async function loadShot(file: File, maxPixels: number, mode: MergeMode): Promise<{ deep: Deep; focal35: number | null; reduced: boolean }> {
  const fail = () => new Error(`No se pudo abrir «${file.name}».`);
  if (isRawFile(file)) {
    const { decodeRaw, DEFAULT_RAW } = await import("./rawImport");
    // En HDR el brillo automático igualaría las exposiciones, que es justo lo que no debe pasar.
    const r = await decodeRaw(file, { ...DEFAULT_RAW, autoBright: mode !== "hdr" }).catch(() => { throw fail(); });
    const full = r.deep ?? fromCanvas(r.canvas);
    r.canvas.width = 0;
    const reduced = full.width * full.height > maxPixels;
    const deep = reduced ? downscaleDeep(full, Math.floor(Math.max(full.width, full.height) * Math.sqrt(maxPixels / (full.width * full.height)))) : full;
    return { deep, focal35: r.info.focal35 !== r.info.focal ? r.info.focal35 : await focal35Of(file), reduced };
  }
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw fail(); });
  const k = Math.min(1, Math.sqrt(maxPixels / (bmp.width * bmp.height)));
  const c = createCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const deep = fromCanvas(c);
  c.width = 0;
  return { deep, focal35: await focal35Of(file), reduced: k < 1 };
}

export interface MergeRequest { mode: MergeMode; files: File[]; align: boolean; deghost: boolean; crop: boolean }

export async function runMerge(r: MergeRequest, status: (text: string, progress: number) => void, cancelled: () => boolean): Promise<void> {
  const limits = mergeLimits(r.mode);
  if (r.files.length < 2) throw new Error("Elige al menos dos fotos.");
  if (r.files.length > limits.files) throw new Error(`Este equipo une hasta ${limits.files} fotos a la vez en este modo.`);
  const perPhoto = Math.min(limits.perPhoto, limits.total / r.files.length);
  const shots: Deep[] = [];
  let focal35: number | null = null, reduced = false;
  for (let i = 0; i < r.files.length; i++) {
    status(`Abriendo ${i + 1} de ${r.files.length}…`, (0.3 * i) / r.files.length);
    const s = await loadShot(r.files[i], perPhoto, r.mode);
    if (cancelled()) return;
    shots.push(s.deep); focal35 ??= s.focal35; reduced ||= s.reduced;
  }
  status(r.mode === "hdr" ? "Fundiendo exposiciones…" : "Buscando coincidencias y uniendo…", 0.3);
  const done = await deepJob<Merged>(r.mode, r.mode === "hdr"
    ? { shots, options: { align: r.align, deghost: r.deghost } }
    : { shots, focal35, options: { crop: r.crop, maxPixels: limits.output } },
    shots.map((s) => s.data.buffer), (f) => status(r.mode === "hdr" ? "Fundiendo exposiciones…" : "Buscando coincidencias y uniendo…", 0.3 + f * 0.7));
  if (cancelled()) return;
  const base = r.files[0].name.replace(/\.[^.]+$/, "");
  await useApp.getState().openFile(new File([done.png as BlobPart], `${base} ${r.mode === "hdr" ? "HDR" : "panorama"}.png`, { type: "image/png" }));
  const st = useApp.getState(), layer = st.doc?.layers.find((l) => l.id === st.activeLayerId);
  if (layer?.kind !== "raster" || !layer.assetId) return;
  putDeep(layer.assetId, done.deep);
  st.switchWorkspace("revelado");
  const notes = [
    `${r.mode === "hdr" ? "HDR listo" : "Panorama listo"}: ${done.deep.width} × ${done.deep.height} px, 16 bits.`,
    done.used < r.files.length ? `${r.files.length - done.used} foto(s) no coincidían con las demás y quedaron fuera.` : "",
    reduced ? "Para no agotar la memoria, las fotos se usaron a menor tamaño." : "",
  ];
  useApp.getState().toast(notes.filter(Boolean).join(" "));
}
