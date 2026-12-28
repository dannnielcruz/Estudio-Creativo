import { create } from "zustand";
import { suggestLens, setLayerAdjustments, makeAdjustments } from "@estudio/document";
import { useApp } from "./store";
import { createCanvas } from "./render";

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
}
export const DEFAULT_RAW: RawOptions = { wb: "camera", half: false, autoBright: true, lens: true };

export interface RawInfo { make: string; model: string; lens: string; iso: number; shutter: number; aperture: number; focal: number; focal35: number }

/** Decodifica un RAW a un lienzo sRGB de 8 bits y devuelve los datos de la toma. */
export async function decodeRaw(file: File, o: RawOptions): Promise<{ canvas: HTMLCanvasElement; info: RawInfo }> {
  const { default: LibRaw } = await import("libraw-wasm");
  const raw = new LibRaw();
  try {
    await raw.open(new Uint8Array(await file.arrayBuffer()), {
      useCameraWb: o.wb === "camera", useAutoWb: o.wb === "auto", halfSize: o.half, noAutoBright: !o.autoBright,
      outputBps: 8, outputColor: 1, userQual: 3, useCameraMatrix: 1,
    });
    const meta = await raw.metadata(true);
    const img = await raw.imageData();
    if (!img || !img.width || !img.height) throw new Error("No se pudo revelar este archivo RAW.");
    const { width: w, height: h, colors } = img, src = img.data as Uint8Array;
    const c = createCanvas(w, h), ctx = c.getContext("2d")!, out = ctx.createImageData(w, h);
    for (let i = 0, j = 0, n = w * h; i < n; i++, j += 4) {
      const k = i * colors;
      out.data[j] = src[k]; out.data[j + 1] = colors > 2 ? src[k + 1] : src[k]; out.data[j + 2] = colors > 2 ? src[k + 2] : src[k]; out.data[j + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    const info: RawInfo = {
      make: meta?.camera_make ?? "", model: meta?.camera_model ?? "", lens: meta?.lens?.Lens ?? "", iso: meta?.iso_speed ?? 0, shutter: meta?.shutter ?? 0,
      aperture: meta?.aperture ?? 0, focal: meta?.focal_len ?? 0, focal35: meta?.lens?.FocalLengthIn35mmFormat || meta?.focal_len || 0,
    };
    return { canvas: c, info };
  } finally { raw.dispose(); }
}

export const describeRaw = (i: RawInfo) => [`${i.make} ${i.model}`.trim(), i.lens, i.focal ? `${Math.round(i.focal)} mm` : "", i.aperture ? `f/${i.aperture.toFixed(1)}` : "", i.shutter ? (i.shutter < 1 ? `1/${Math.round(1 / i.shutter)} s` : `${i.shutter} s`) : "", i.iso ? `ISO ${Math.round(i.iso)}` : ""].filter(Boolean).join(" · ");

// ---------- Diálogo ----------

interface RawStore { file: File | null; busy: boolean; /** abrir como proyecto nuevo aunque haya uno abierto */ fresh: boolean; ask(f: File, fresh?: boolean): void; close(): void; setBusy(b: boolean): void }
export const useRaw = create<RawStore>((set) => ({ file: null, busy: false, fresh: false, ask: (file, fresh = false) => set({ file, fresh, busy: false }), close: () => set({ file: null, busy: false }), setBusy: (busy) => set({ busy }) }));

/** Revela el RAW y lo abre como foto en Revelado (proyecto nuevo, o capa nueva si ya hay uno abierto). */
export async function openRaw(file: File, o: RawOptions): Promise<void> {
  const app = useApp.getState();
  const { canvas, info } = await decodeRaw(file, o);
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo preparar la imagen."))), "image/png"));
  const png = new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  const inEditor = !useRaw.getState().fresh && !!app.doc && app.screen === "editor";
  if (inEditor) await useApp.getState().importImage(png); else await useApp.getState().openFile(png);
  const st = useApp.getState(), id = st.activeLayerId;
  if (o.lens && id && st.doc) {
    const s = suggestLens(info.focal35);
    if (s.lensDistortion || s.lensVignette || s.lensCa) st.commit("Sugerencia de lente", (d) => setLayerAdjustments(d, id, makeAdjustments(s)));
  }
  st.switchWorkspace("revelado");
  const d = describeRaw(info);
  useApp.getState().toast(d ? `RAW revelado: ${d}` : "RAW revelado");
}
