import { create } from "zustand";
import { suggestLens, setLayerAdjustments, makeAdjustments, newDeep, readGainMaps, applyGainMaps, type Deep } from "@estudio/document";
import { useApp } from "./store";
import { createCanvas } from "./render";
import { putDeep } from "./deepStore";
import { canvasFile, deepCanvas, deepImage } from "./deepOpen";
import { androidApp } from "./platform";

export { RAW_EXT, RAW_ACCEPT, RAW_EXTENSIONS, isRawFile } from "./rawExt";

export interface RawOptions {
  /** balance de blancos: el que grabó la cámara o automático */
  wb: "camera" | "auto";
  /** mitad de ancho y alto (un cuarto de los píxeles): más rápido y ligero */
  half: boolean;
  /** brillo automático de LibRaw; apagado deja la imagen tal como la midió el sensor (más oscura, con más margen) */
  autoBright: boolean;
  /** poner la sugerencia de corrección de lente según la focal */
  lens: boolean;
  /** conservar los 16 bits por canal que entrega el revelado del RAW */
  deep: boolean;
}
export const DEFAULT_RAW: RawOptions = { wb: "camera", half: false, autoBright: true, lens: true, deep: true };
/** Megapíxeles hasta los que se conservan los 16 bits: más no cabe con holgura en 8 GB o en la tablet. */
export const deepLimit = () => (androidApp() ? 26e6 : 36e6);

export interface RawInfo { make: string; model: string; lens: string; iso: number; shutter: number; aperture: number; focal: number; focal35: number }

/** Decodifica un RAW a sRGB (lienzo de 8 bits y, con `deep`, también los 16) y devuelve los datos de la toma. */
export async function decodeRaw(file: File, o: RawOptions): Promise<{ canvas(): HTMLCanvasElement; info: RawInfo; deep?: Deep; tooBig?: boolean; shaded?: boolean }> {
  const { default: LibRaw } = await import("libraw-wasm");
  const raw = new LibRaw();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Antes de abrir: el decodificador se queda con los bytes.
    const gains = readGainMaps(bytes);
    await raw.open(bytes, {
      useCameraWb: o.wb === "camera", useAutoWb: o.wb === "auto", halfSize: o.half, noAutoBright: !o.autoBright || !!gains,
      outputBps: o.deep || gains ? 16 : 8, outputColor: 1, userQual: 3, useCameraMatrix: 1,
    });
    const meta = await raw.metadata(true);
    const img = await raw.imageData();
    if (!img || !img.width || !img.height) throw new Error("No se pudo revelar este archivo RAW.");
    // Ya está copiado: se cierra el decodificador antes de seguir, que ocupa varias veces la foto.
    raw.dispose();
    const { width: w, height: h, colors } = img;
    // Con 16 bits LibRaw puede entregar los bytes sueltos (en el orden del equipo).
    const src = (o.deep || gains) && img.data instanceof Uint8Array ? new Uint16Array(img.data.buffer, img.data.byteOffset, img.data.byteLength / 2) : img.data;
    const shaded = !!gains && !!meta?.color_data?.rgb_cam && applyGainMaps(src as Uint8Array | Uint16Array, w, h, colors, meta.flip, meta.color_data.rgb_cam, gains, o.autoBright ? 0.01 : undefined);
    const wide = src instanceof Uint16Array, keep = wide && o.deep;
    let deep: Deep | undefined;
    if (keep && w * h <= deepLimit()) {
      // Si ya viene como RGB en su propio bloque, es la foto: no se copia.
      if (colors === 3 && src.byteOffset === 0 && src.length === w * h * 3 && src.buffer.byteLength === src.byteLength) deep = { width: w, height: h, data: src as Uint16Array<ArrayBuffer> };
      else {
        deep = newDeep(w, h);
        for (let i = 0, n = w * h; i < n; i++) for (let ch = 0; ch < 3; ch++) deep.data[i * 3 + ch] = src[i * colors + (colors > 2 ? ch : 0)];
      }
    }
    /** El lienzo de 8 bits, solo para quien lo pida. */
    const canvas = () => {
      if (deep?.data.length) return deepCanvas(deep);
      const c = createCanvas(w, h), ctx = c.getContext("2d")!, out = ctx.createImageData(w, h), shift = wide ? 8 : 0;
      for (let i = 0, j = 0, n = w * h; i < n; i++, j += 4) {
        const k = i * colors;
        for (let ch = 0; ch < 3; ch++) out.data[j + ch] = src[colors > 2 ? k + ch : k] >> shift;
        out.data[j + 3] = 255;
      }
      ctx.putImageData(out, 0, 0);
      return c;
    };
    const info: RawInfo = {
      make: meta?.camera_make ?? "", model: meta?.camera_model ?? "", lens: meta?.lens?.Lens ?? "", iso: meta?.iso_speed ?? 0, shutter: meta?.shutter ?? 0,
      aperture: meta?.aperture ?? 0, focal: meta?.focal_len ?? 0, focal35: meta?.lens?.FocalLengthIn35mmFormat || meta?.focal_len || 0,
    };
    return { canvas, info, deep, tooBig: keep && !deep, shaded };
  } finally { raw.dispose(); }
}

export const describeRaw = (i: RawInfo) => [`${i.make} ${i.model}`.trim(), i.lens, i.focal ? `${Math.round(i.focal)} mm` : "", i.aperture ? `f/${i.aperture.toFixed(1)}` : "", i.shutter ? (i.shutter < 1 ? `1/${Math.round(1 / i.shutter)} s` : `${i.shutter} s`) : "", i.iso ? `ISO ${Math.round(i.iso)}` : ""].filter(Boolean).join(" · ");

// ---------- Diálogo ----------

interface RawStore { file: File | null; busy: boolean; /** abrir como proyecto nuevo aunque haya uno abierto */ fresh: boolean; ask(f: File, fresh?: boolean): void; close(): void; setBusy(b: boolean): void }
export const useRaw = create<RawStore>((set) => ({ file: null, busy: false, fresh: false, ask: (file, fresh = false) => set({ file, fresh, busy: false }), close: () => set({ file: null, busy: false }), setBusy: (busy) => set({ busy }) }));

/** Revela el RAW y lo abre como foto en Revelado (proyecto nuevo, o capa nueva si ya hay uno abierto). */
export async function openRaw(file: File, o: RawOptions): Promise<void> {
  const app = useApp.getState();
  const { canvas, info, deep, tooBig, shaded } = await decodeRaw(file, o);
  const name = file.name.replace(/\.[^.]+$/, "") + ".png";
  const made = deep ? await deepImage(deep, name) : null;
  const bitmap = made?.canvas ?? canvas();
  const png = made?.file ?? await canvasFile(bitmap, name);
  const inEditor = !useRaw.getState().fresh && !!app.doc && app.screen === "editor";
  if (inEditor) await useApp.getState().importImage(png, bitmap); else await useApp.getState().openFile(png, bitmap);
  const st = useApp.getState(), id = st.activeLayerId;
  // La foto de 16 bits se guarda antes de tocar ajustes, para que no se vuelva a leer del PNG.
  const added = st.doc?.layers.find((l) => l.id === id);
  if (made && added?.kind === "raster" && added.assetId) putDeep(added.assetId, made.deep);
  if (o.lens && id && st.doc) {
    // Si el archivo ya corrigió la caída de luz, no se sugiere otra vez.
    const s = suggestLens(info.focal35);
    if (shaded) s.lensVignette = 0;
    if (s.lensDistortion || s.lensVignette || s.lensCa) st.commit("Sugerencia de lente", (d) => setLayerAdjustments(d, id, makeAdjustments(s)));
  }
  st.switchWorkspace("revelado");
  const d = describeRaw(info);
  const note = tooBig ? " · Es demasiado grande para conservar 16 bits en este equipo: se abrió a 8." : deep ? " · 16 bits" : "";
  useApp.getState().toast((d ? `RAW revelado: ${d}` : "RAW revelado") + note);
}
