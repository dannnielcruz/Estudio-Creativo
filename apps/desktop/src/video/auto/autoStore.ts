import { create } from "zustand";
import {
  autoThreshold, buildRoto, clipEnd, clipSilences, clipSourceTime, findClip, findSilences, getVideo, levelsDb, maskOutline, nudgeFrame, pickSubject,
  reframeClip, removeRanges, resizeCanvas, smoothSubject, updateVideo, editClip,
  type SilenceOptions, type Span, type SubjectSample, type VClip,
} from "@estudio/document";
import { useApp } from "../../store";
import { beginTask } from "../../busy";
import { decodeBlob, mediaBlob } from "../mediaStore";
import { player, transport, useVideo } from "../videoStore";

const app = () => useApp.getState();
const video = () => getVideo(app().doc!);
const refresh = () => setTimeout(() => player.refresh(), 0);
/** Cada cuánto se mira el video (s). */
const STEP = 0.25;

export interface SilenceState { clipId: string; docId: string; levels: Float32Array; options: SilenceOptions; off: number[]; shiftOthers: boolean }
interface Auto {
  job: { title: string; progress: number } | null;
  silence: SilenceState | null;
}
export const useAuto = create<Auto>(() => ({ job: null, silence: null }));

let abort: AbortController | null = null;
class Cancelled extends Error {}
export const cancelAuto = () => abort?.abort();

/** Un análisis largo: barra de progreso, cancelar, y avisar a la actualización de que no reinicie. */
async function job(title: string, fn: (progress: (v: number) => void, check: () => void) => Promise<void>) {
  if (useAuto.getState().job) return;
  transport.pause();
  const ctl = (abort = new AbortController()), end = beginTask("un análisis de video"), docId = app().doc?.id;
  useAuto.setState({ job: { title, progress: 0 } });
  try {
    await fn(
      (progress) => useAuto.setState({ job: { title, progress } }),
      () => { if (ctl.signal.aborted || app().doc?.id !== docId) throw new Cancelled(); },
    );
  } catch (e) {
    if (!(e instanceof Cancelled)) app().toast((e as Error).message || "No se pudo analizar el clip.", "error");
  } finally { useAuto.setState({ job: null }); abort = null; end(); }
}

/** El clip pedido; si no, el seleccionado; si no, el que está bajo el cabezal. */
function targetClip(id: string | undefined, fits: (c: VClip) => boolean): VClip | null {
  const v = video(), t = player.time, sel = useVideo.getState().selected;
  const all = v.tracks.flatMap((tr) => (tr.locked || tr.subtitles ? [] : tr.clips)).filter(fits);
  return all.find((c) => c.id === id) ?? all.find((c) => sel.includes(c.id)) ?? all.find((c) => c.start <= t && clipEnd(c) > t) ?? (all.length === 1 ? all[0] : null);
}
const mediaOf = (c: VClip) => video().media[c.mediaId ?? ""];
const hasSound = (c: VClip) => c.kind === "media" && !!mediaOf(c)?.hasAudio;
const hasPicture = (c: VClip) => c.kind === "media" && (mediaOf(c)?.kind === "video" || mediaOf(c)?.kind === "image");

// ---------- Silencios ----------

export async function openSilences(id?: string) {
  const clip = targetClip(id, hasSound);
  if (!clip) return void app().toast("Selecciona un clip con sonido para buscar sus silencios.", "info");
  if (clip.reverse || clip.curve?.length) return void app().toast("Con el clip invertido o con curva de velocidad no se pueden quitar silencios. Quítalos primero y aplica el efecto después.", "info");
  await job("Escuchando el clip…", async (_progress, check) => {
    const blob = mediaBlob(clip.mediaId!); if (!blob) throw new Error("El medio no está disponible: vuelve a vincularlo.");
    let buf: AudioBuffer;
    try { buf = await decodeBlob(blob); } catch { throw new Error("No se pudo leer el sonido de ese archivo."); }
    check();
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
    const levels = levelsDb(mono, buf.sampleRate);
    useVideo.getState().set({ selected: [clip.id] });
    useAuto.setState({ silence: { clipId: clip.id, docId: app().doc!.id, levels, options: { threshold: autoThreshold(levels), minSilence: 0.6, pad: 0.12 }, off: [], shiftOthers: true } });
  });
}

/** Los cortes propuestos con los ajustes actuales, en tiempo de la línea. */
export function proposedCuts(s: SilenceState): Span[] {
  const clip = findClip(video(), s.clipId)?.clip;
  return clip ? clipSilences(clip, findSilences(s.levels, s.options)) : [];
}

export const closeSilences = () => useAuto.setState({ silence: null });

export function applySilences() {
  const s = useAuto.getState().silence; if (!s || app().doc?.id !== s.docId) return closeSilences();
  const cuts = proposedCuts(s).filter((_, i) => !s.off.includes(i));
  if (!cuts.length) return;
  const r = removeRanges(video(), s.clipId, cuts, s.shiftOthers);
  if (!r.cuts) return void app().toast("No se pudo cortar: revisa que la pista no esté bloqueada.", "info");
  app().commit("Quitar silencios", (d) => updateVideo(d, () => r.video));
  useVideo.getState().set({ selected: [] });
  closeSilences(); refresh();
  app().toast(`${r.cuts} ${r.cuts === 1 ? "silencio quitado" : "silencios quitados"}: ${r.removed.toFixed(1)} s menos.`);
}

// ---------- Vertical automático ----------

/** Lienzo vertical del proyecto: el que ya tenga, o 1080 × 1920. */
const verticalSize = () => { const d = app().doc!; return d.height > d.width ? { w: d.width, h: d.height } : { w: 1080, h: 1920 }; };

/** Reencuadra a vertical siguiendo al sujeto: los clips elegidos o, sin selección, todos los de video. */
export async function autoVertical() {
  if (!app().doc) return;
  const v = video(), sel = useVideo.getState().selected;
  const all = v.tracks.filter((t) => t.kind === "video" && !t.locked && !t.subtitles).flatMap((t) => t.clips).filter(hasPicture);
  const chosen = all.filter((c) => sel.includes(c.id));
  const clips = chosen.length ? chosen : all.filter((c) => mediaOf(c)!.kind === "video");
  if (!clips.length) return void app().toast("Añade un video a la línea de tiempo para pasarlo a vertical.", "info");
  await job("Siguiendo al sujeto…", async (progress, check) => {
    const { openFrames } = await import("./frames");
    const { findPeople } = await import("../../segment/person");
    const paths = new Map<string, { t: number; x: number }[]>();
    const total = clips.reduce((n, c) => n + Math.ceil(c.duration / STEP) + 1, 0);
    let done = 0, unseen = 0;
    for (const clip of clips) {
      const media = mediaOf(clip)!, frames = await openFrames(media);
      try {
        const n = media.kind === "image" ? 1 : Math.ceil(clip.duration / STEP) + 1;
        const samples: SubjectSample[] = [];
        let last: number | null = null;
        for (let i = 0; i < n; i++) {
          check();
          const t = Math.min(i * STEP, Math.max(0, clip.duration - 0.02));
          const frame = await frames.grab(clipSourceTime(clip, clip.start + t));
          const box = pickSubject(await findPeople(frame, frames.width, frames.height), last);
          if (box) last = box.x + box.w / 2;
          samples.push({ t, x: box ? box.x + box.w / 2 : null });
          progress(++done / total);
          await new Promise((r) => setTimeout(r));
        }
        if (samples.every((s) => s.x === null)) unseen++;
        paths.set(clip.id, smoothSubject(samples));
      } finally { frames.close(); }
    }
    check();
    const { w, h } = verticalSize();
    app().commit("Vertical automático", (doc) => {
      const sized = doc.width === w && doc.height === h ? doc : resizeCanvas(doc, w, h);
      return updateVideo(sized, (p) => clips.reduce((acc, c) => editClip(acc, c.id, (x) => reframeClip(x, p.media[x.mediaId!], w, h, paths.get(c.id)!)), p));
    });
    refresh();
    app().toast(unseen ? `Listo en vertical. En ${unseen} ${unseen === 1 ? "clip no vi a nadie y quedó centrado" : "clips no vi a nadie y quedaron centrados"}: ajusta el encuadre a mano.` : "Listo en vertical. Si algo quedó mal encuadrado, ajusta «Encuadre» en el clip.");
  });
}

/** Corrección a mano del encuadre: desplaza todo el recorrido. */
export function nudge(clipId: string, dx: number, live = false) {
  const fn = (d: Parameters<typeof updateVideo>[0]) => updateVideo(d, (p) => editClip(p, clipId, (c) => nudgeFrame(c, p.media[c.mediaId!], d.width, d.height, dx)));
  if (live) app().preview(fn); else app().commit("Ajustar encuadre", fn);
  refresh();
}

// ---------- Rotoscopía automática ----------

export async function autoRoto(id?: string) {
  const clip = targetClip(id, hasPicture);
  if (!clip) return void app().toast("Selecciona un clip de video o imagen para recortar a la persona.", "info");
  const media = mediaOf(clip)!;
  await job("Recortando a la persona…", async (progress, check) => {
    const { openFrames } = await import("./frames");
    const { findPeople, personMask } = await import("../../segment/person");
    // El tramo del medio que usa el clip (con velocidad, curva o invertido).
    let from = Infinity, to = -Infinity;
    for (let i = 0; i <= 100; i++) { const s = clipSourceTime(clip, clip.start + (clip.duration * i) / 100); from = Math.min(from, s); to = Math.max(to, s); }
    const n = media.kind === "image" ? 1 : Math.max(2, Math.ceil((to - from) / STEP) + 1);
    const step = n > 1 ? (to - from) / (n - 1) : 0;
    const frames = await openFrames(media);
    const shapes: { t: number; p: number[] | null }[] = [];
    let last: number | null = null, several = false;
    try {
      for (let i = 0; i < n; i++) {
        check();
        const t = from + i * step;
        const frame = await frames.grab(t);
        const people = await findPeople(frame, frames.width, frames.height);
        const box = pickSubject(people, last);
        if (box) last = box.x + box.w / 2;
        several ||= people.length > 1;
        const mask = await personMask(frame, frames.width, frames.height, 640, box ? [people.find((p) => p === box)!] : []);
        shapes.push({ t, p: maskOutline(mask.data, mask.width, mask.height) });
        progress((i + 1) / n);
        await new Promise((r) => setTimeout(r));
      }
    } finally { frames.close(); }
    check();
    const roto = buildRoto(shapes);
    if (!roto) throw new Error("No encontré a ninguna persona en este clip. Puedes dibujar la máscara a mano.");
    app().commit("Recortar persona", (d) => updateVideo(d, (p) => editClip(p, clip.id, (c) => ({ ...c, roto }))));
    useVideo.getState().set({ selected: [clip.id], rotoEdit: clip.id });
    refresh();
    const missed = shapes.filter((s) => !s.p).length;
    app().toast(`Persona recortada con ${roto.keys.length} fotogramas clave. Arrastra los vértices para corregir.${several ? " Había varias: seguí a la principal." : ""}${missed ? ` En ${missed} de ${n} fotogramas no la vi.` : ""}`);
  });
}
