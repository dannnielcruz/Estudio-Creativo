/** Video del proceso: una foto del lienzo después de cada cambio, y al final un MP4 (o WebM). */
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, getFirstEncodableVideoCodec } from "mediabunny";
import { create } from "zustand";
import { saveFile } from "../platform";
import { useApp } from "../store";

const MAX_SIDE = 1080, MAX_FRAMES = 600, FPS = 8;

interface State { recording: boolean; frames: Blob[]; busy: boolean; start(): void; stop(): void; save(): Promise<void> }

let off: (() => void) | null = null;

async function snapshot() {
  const src = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas");
  if (!src) return;
  const k = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round((src.width * k) / 2) * 2); c.height = Math.max(2, Math.round((src.height * k) / 2) * 2);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
  if (!blob) return;
  let frames = [...useTimelapse.getState().frames, blob];
  // Sesiones largas: se quita un cuadro de cada dos y el video queda más rápido, sin llenar la memoria.
  if (frames.length > MAX_FRAMES) frames = frames.filter((_, i) => i % 2 === 0 || i === frames.length - 1);
  useTimelapse.setState({ frames });
}

export const useTimelapse = create<State>((set, get) => ({
  recording: false,
  frames: [],
  busy: false,
  start() {
    off?.();
    set({ recording: true, frames: [] });
    let timer = 0;
    void snapshot();
    const un = useApp.subscribe((s, prev) => {
      if (s.doc === prev.doc) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => void snapshot(), 200); // después de que el lienzo se repinte
    });
    off = () => { un(); clearTimeout(timer); off = null; };
  },
  stop() { off?.(); set({ recording: false }); },
  async save() {
    const { frames, busy } = get();
    if (busy || !frames.length) return;
    set({ busy: true });
    try {
      const first = await createImageBitmap(frames[0]);
      const c = document.createElement("canvas"); c.width = first.width; c.height = first.height;
      const g = c.getContext("2d")!;
      const size = { width: c.width, height: c.height, frameRate: FPS };
      let kind: "mp4" | "webm" = "mp4";
      let codec = await getFirstEncodableVideoCodec(["avc"], size).catch(() => null);
      if (!codec) { kind = "webm"; codec = await getFirstEncodableVideoCodec(["vp9", "vp8"], size).catch(() => null); }
      if (!codec) throw new Error("Este equipo no puede codificar video.");
      const target = new BufferTarget();
      const output = new Output({ format: kind === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
      const video = new CanvasSource(c, { codec, bitrate: QUALITY_HIGH });
      output.addVideoTrack(video, { frameRate: FPS });
      await output.start();
      let t = 0;
      for (let i = 0; i < frames.length; i++) {
        const bmp = i ? await createImageBitmap(frames[i]) : first;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close();
        const hold = i === frames.length - 1 ? 2 : 1 / FPS; // el resultado se queda dos segundos
        await video.add(t, hold);
        t += hold;
      }
      await output.finalize();
      const blob = new Blob([target.buffer!], { type: kind === "mp4" ? "video/mp4" : "video/webm" });
      const name = `${useApp.getState().doc?.name || "dibujo"}-proceso.${kind}`;
      if (await saveFile({ blob, defaultName: name, filterName: "Video", extensions: [kind] })) useApp.getState().toast(`Video guardado: ${name}`);
    } catch (e) {
      useApp.getState().toast(e instanceof Error ? e.message : "No se pudo crear el video.", "error");
    } finally { set({ busy: false }); }
  },
}));
