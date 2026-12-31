/** Trabajo pesado de las fotos de 16 bits, HDR y panoramas, fuera del hilo de la interfaz. */
import { decodePng16, developDeep, encodePng16, encodeTiff16, frameDeep, mergeHdr, stitchPanorama, type HdrOptions, type PanoOptions, type Adjustments, type Deep, type Framing, type LocalAdjust } from "@estudio/document";

export interface DeepJobs {
  encode: { deep: Deep };
  decode: { png: Uint8Array };
  export: { deep?: Deep; png?: Uint8Array; adjustments?: Adjustments; local?: LocalAdjust[]; framing: Framing; docWidth: number; docHeight: number; format: "tiff" | "png" };
  hdr: { shots: Deep[]; options: HdrOptions };
  pano: { shots: Deep[]; focal35: number | null; options: PanoOptions };
}
export interface Merged { deep: Deep; png: Uint8Array; used: number }
export type DeepOp = keyof DeepJobs;
export interface DeepRequest { id: number; op: DeepOp; job: DeepJobs[DeepOp] }
export type DeepReply = { id: number; progress: number } | { id: number; done: unknown } | { id: number; error: string };

const post = (m: DeepReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = ({ data }: MessageEvent<DeepRequest>) => {
  const { id, op } = data;
  const progress = (f: number) => post({ id, progress: f });
  try {
    if (op === "encode") {
      const png = encodePng16((data.job as DeepJobs["encode"]).deep);
      post({ id, done: png }, [png.buffer]);
    } else if (op === "decode") {
      const d = decodePng16((data.job as DeepJobs["decode"]).png);
      post({ id, done: d }, [d.data.buffer]);
    } else if (op === "hdr" || op === "pano") {
      let deep: Deep, used: number;
      if (op === "hdr") {
        const j = data.job as DeepJobs["hdr"];
        deep = mergeHdr(j.shots, j.options, (f) => progress(f * 0.9)).image; used = j.shots.length;
      } else {
        const j = data.job as DeepJobs["pano"];
        const r = stitchPanorama(j.shots, j.focal35, j.options, (f) => progress(f * 0.9));
        deep = r.image; used = r.used.length;
      }
      const png = encodePng16(deep);
      post({ id, done: { deep, png, used } satisfies Merged }, [deep.data.buffer, png.buffer]);
    } else {
      const j = data.job as DeepJobs["export"];
      const src = j.deep ?? decodePng16(j.png!);
      const developed = developDeep(src, j.adjustments, j.local, (f) => progress(f * 0.9));
      const framed = frameDeep(developed, j.framing, j.docWidth, j.docHeight);
      const out = j.format === "tiff" ? encodeTiff16(framed) : encodePng16(framed);
      post({ id, done: out }, [out.buffer]);
    }
  } catch (e) {
    const msg = e instanceof RangeError ? "No hay memoria suficiente para esta imagen. Ábrela a la mitad de tamaño o cierra otras apps." : (e as Error).message;
    post({ id, error: msg });
  }
};
