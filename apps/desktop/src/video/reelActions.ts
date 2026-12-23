import {
  CAPTION_COLOR, applyZoom, createVideoProject, cutAtBeats, detectBeats, editClip, findClip, getVideo, newMediaClip, placeClip, addMedia, clipEnd,
  resizeCanvas, updateTrack, type CaptionAnim, type VClip, type VideoProject, type ZoomStyle, type ClipEnter, type LoopType,
} from "@estudio/document";
import { useApp } from "../store";
import { decodeBlob, importMediaFile, mediaBlob } from "./mediaStore";
import { edit, player, useVideo } from "./videoStore";
import { stickerFile } from "./stickers";

const video = (): VideoProject => { const d = useApp.getState().doc; return d ? getVideo(d) : createVideoProject(); };
const toast = (m: string, k?: "info" | "error") => useApp.getState().toast(m, k);
const change = (label: string, id: string, fn: (c: VClip) => VClip) => edit(label, (v) => editClip(v, id, fn));

export function setEnter(id: string, enter: ClipEnter | null) {
  change("Animación de entrada", id, (c) => { const { enter: _e, ...rest } = c; void _e; return enter ? { ...rest, enter } : rest; });
}
export function setLoop(id: string, loop: LoopType | null) {
  change("Movimiento en bucle", id, (c) => { const { loop: _l, ...rest } = c; void _l; return loop ? { ...rest, loop } : rest; });
}

const withCaption = (anim: CaptionAnim | null, color?: string) => (c: VClip): VClip => {
  const { caption, ...rest } = c;
  return anim ? { ...rest, caption: { anim, color: color ?? caption?.color ?? CAPTION_COLOR } } : rest;
};
export function setCaption(id: string, anim: CaptionAnim | null, color?: string) { change("Animación por palabra", id, withCaption(anim, color)); }

/** La misma animación en todos los subtítulos de la pista del clip. */
export function captionWholeTrack(id: string) {
  const f = findClip(video(), id); if (!f?.clip.caption) return;
  const cap = f.clip.caption;
  edit("Animar toda la pista", (v) => updateTrack(v, f.track.id, { clips: f.track.clips.map((c) => (c.kind === "title" ? withCaption(cap.anim, cap.color)(c) : c)) }));
  toast("Animación aplicada a toda la pista.");
}

/** Clip de imagen o video sobre el que actúa el punch-in: el seleccionado o el de más arriba bajo el cabezal. */
function zoomTarget(id?: string) {
  const v = video(); const t = player.time;
  const want = id ?? useVideo.getState().selected[0];
  const visual = (c: VClip) => c.kind === "media" && v.media[c.mediaId ?? ""]?.kind !== "audio";
  const picked = findClip(v, want)?.clip;
  return picked && visual(picked) ? picked : v.tracks.filter((tr) => tr.kind === "video" && !tr.locked).flatMap((tr) => tr.clips.filter((c) => visual(c) && c.start <= t && clipEnd(c) > t)).at(-1);
}

export function zoomClip(style: ZoomStyle, id?: string) {
  const c = zoomTarget(id);
  if (!c) { toast("Coloca el cabezal sobre un clip de video o imagen."); return; }
  change(style === "quitar" ? "Quitar zoom" : "Zoom", c.id, (x) => applyZoom(x, style, player.time - x.start));
}

export async function findBeats(id: string) {
  const f = findClip(video(), id); const blob = f?.clip.mediaId ? mediaBlob(f.clip.mediaId) : null;
  if (!f || !blob) { toast("No se encontró el archivo de ese clip.", "error"); return; }
  let buf: AudioBuffer;
  try { buf = await decodeBlob(blob); } catch { toast("No se pudo leer el sonido de ese archivo.", "error"); return; }
  const mono = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
  const r = detectBeats(mono, buf.sampleRate);
  if (!r.beats.length) { toast("No encontré un pulso claro en este audio."); return; }
  change("Detectar golpes", id, (c) => ({ ...c, beats: r.beats }));
  toast(`${r.beats.length} golpes a ${r.bpm} pulsos por minuto. Los cortes se pegan a ellos.`);
}
export const clearBeats = (id: string) => change("Quitar golpes", id, (c) => { const { beats: _b, ...rest } = c; void _b; return rest; });

export function cutOnBeats(every: number) {
  const ids = useVideo.getState().selected.filter((i) => findClip(video(), i)?.track.kind === "video");
  const r = cutAtBeats(video(), every, ids);
  if (!r.cuts) { toast("No hay clips de video que crucen los golpes."); return; }
  edit("Cortar en los golpes", () => r.video);
  useVideo.setState({ selected: [] });
  toast(`${r.cuts} cortes en los golpes.`);
}

/** Añade un sticker propio o un archivo (PNG, GIF, SVG…) en el cabezal, en la pista libre más alta. */
export async function addStickerFile(file: File) {
  const item = await importMediaFile(file);
  if (!item || item.kind !== "image") { toast("Elige una imagen o un GIF.", "error"); return; }
  const doc = useApp.getState().doc!; const t = player.time;
  const fit = Math.min(doc.width / Math.max(1, item.width), doc.height / Math.max(1, item.height));
  // Un sticker ocupa cerca de un tercio del lado corto.
  const scale = Math.round((Math.min(doc.width, doc.height) * 0.34) / Math.max(1, Math.max(item.width, item.height) * fit) * 1000) / 1000;
  const clip = newMediaClip(item, t, { duration: 3, scale, enter: { type: "salto", duration: 0.35 } });
  edit("Añadir sticker", (v) => {
    const free = [...v.tracks].reverse().find((tr) => tr.kind === "video" && !tr.locked && !tr.clips.some((c) => c.start < t + 2.95 && clipEnd(c) > t + 0.05));
    const track = free ?? [...v.tracks].reverse().find((tr) => tr.kind === "video" && !tr.locked);
    return track ? placeClip(addMedia(v, item), track.id, clip) : v;
  });
  useVideo.setState({ selected: [clip.id] });
}
export async function addSticker(id: string) { const f = await stickerFile(id); if (f) await addStickerFile(f); }

/** Lienzo vertical 9:16. El lienzo es común a todos los espacios, así que se centra sin estirar nada. */
export function setReelFormat() {
  const d = useApp.getState().doc; if (!d) return;
  if (d.width === 1080 && d.height === 1920) { toast("El video ya está en vertical 9:16."); return; }
  useApp.getState().commit("Formato reel 9:16", (doc) => resizeCanvas(doc, 1080, 1920));
  setTimeout(() => player.refresh(), 0);
  toast("Lienzo en vertical 1080 × 1920. Se comparte con los demás espacios; puedes deshacerlo.");
}
