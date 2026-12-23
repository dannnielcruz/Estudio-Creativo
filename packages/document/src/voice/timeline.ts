/** El guion en la línea de tiempo: la pista de voz, sus clips y las palabras con tiempos. */
import { clipEnd, clipSpeed, findClip, newMediaClip, newTrack, type MediaItem, type VClip, type VideoProject, type VTrack } from "../video";
import { voiceCacheKey, layoutLines, type VoiceLine } from "./script";
import type { ClipSpeech } from "./project";
import type { Word } from "./types";

export const voiceTrack = (v: VideoProject): VTrack | undefined => v.tracks.find((t) => t.kind === "audio" && t.voice);
export const lineClip = (v: VideoProject, lineId: string): VClip | undefined => voiceTrack(v)?.clips.find((c) => c.speech?.lineId === lineId);

export type LineState = "vacia" | "lista" | "cambio" | "grabada";

/** ¿El audio de esta frase sigue correspondiendo a lo que dice el guion? */
export function lineState(v: VideoProject, line: VoiceLine, engine: string): LineState {
  const c = lineClip(v, line.id);
  if (!c?.speech || !c.mediaId || !v.media[c.mediaId]) return "vacia";
  if (c.speech.engine === "grabada") return "grabada";
  return c.speech.key === voiceCacheKey(line, engine) ? "lista" : "cambio";
}

/** Recoloca los clips de la pista de voz en el orden del guion, cada uno tras la pausa del anterior. */
export function arrangeVoice(v: VideoProject, lines: VoiceLine[], from?: number): VideoProject {
  const track = voiceTrack(v);
  if (!track) return v;
  const mine = lines.flatMap((l) => { const clip = track.clips.find((c) => c.speech?.lineId === l.id); return clip ? [{ clip, pauseAfter: l.pauseAfter }] : []; });
  if (!mine.length) return v;
  const at = layoutLines(mine.map((m) => ({ duration: m.clip.duration, pauseAfter: m.pauseAfter })), from ?? Math.min(...mine.map((m) => m.clip.start)));
  const moved = new Map(mine.map((m, i) => [m.clip.id, at[i].start]));
  const clips = track.clips.map((c) => (moved.has(c.id) ? { ...c, start: moved.get(c.id)! } : c)).sort((a, b) => a.start - b.start);
  return { ...v, tracks: v.tracks.map((t) => (t.id === track.id ? { ...t, clips } : t)) };
}

/** Pone (o reemplaza) el audio de una frase y reacomoda las demás sin regenerarlas. */
export function setLineAudio(v: VideoProject, lines: VoiceLine[], line: VoiceLine, item: MediaItem, speech: ClipSpeech, words: Word[] | undefined, at: number): VideoProject {
  let cur: VideoProject = { ...v, media: { ...v.media, [item.id]: item } };
  let track = voiceTrack(cur);
  if (!track) {
    track = { ...newTrack("audio", cur.tracks.filter((t) => t.kind === "audio").length + 1), name: "Voz", voice: true };
    cur = { ...cur, tracks: [...cur.tracks, track] };
  }
  if (track.locked) return v;
  const old = track.clips.find((c) => c.speech?.lineId === line.id);
  const anchor = Math.min(...track.clips.filter((c) => c.speech).map((c) => c.start), Infinity);
  const clip = newMediaClip(item, old?.start ?? at, { name: line.text.slice(0, 28) || "Voz", speech, ...(words ? { words } : {}), ...(old ? { volume: old.volume } : {}) });
  // Una frase nueva va después de la anterior del guion que ya tenga audio.
  const before = lines.slice(0, Math.max(0, lines.findIndex((l) => l.id === line.id))).reverse()
    .map((l) => ({ l, c: track!.clips.find((c) => c.speech?.lineId === l.id) })).find((x) => x.c);
  if (!old) clip.start = before ? clipEnd(before.c!) + before.l.pauseAfter : Number.isFinite(anchor) ? anchor : at;
  const clips = [...track.clips.filter((c) => c.speech?.lineId !== line.id), clip];
  cur = { ...cur, tracks: cur.tracks.map((t) => (t.id === track!.id ? { ...t, clips } : t)) };
  // El audio anterior de la frase ya no se usa en ningún clip: se quita del proyecto.
  if (old?.mediaId && old.mediaId !== item.id && !cur.tracks.some((t) => t.clips.some((c) => c.mediaId === old.mediaId))) {
    const { [old.mediaId]: _gone, ...media } = cur.media;
    cur = { ...cur, media };
  }
  return arrangeVoice(cur, lines, Number.isFinite(anchor) ? anchor : clip.start);
}

export function removeLineAudio(v: VideoProject, lineId: string): VideoProject {
  const c = lineClip(v, lineId);
  if (!c || !findClip(v, c.id) || voiceTrack(v)!.locked) return v;
  const tracks = v.tracks.map((t) => ({ ...t, clips: t.clips.filter((x) => x.id !== c.id) }));
  const media = { ...v.media };
  if (c.mediaId && !tracks.some((t) => t.clips.some((x) => x.mediaId === c.mediaId))) delete media[c.mediaId];
  return { ...v, tracks, media };
}

/** Palabras de todas las pistas de voz, en tiempos de la línea de tiempo (para los subtítulos). */
export function timelineWords(v: VideoProject): Word[] {
  return v.tracks.filter((t) => t.voice && !t.muted).flatMap((t) => t.clips.flatMap((c) => (c.words ?? []).flatMap((w) => {
    const sp = clipSpeed(c), start = c.start + (w.start - c.in) / sp, end = c.start + (w.end - c.in) / sp;
    return end > c.start && start < clipEnd(c) ? [{ start: Math.max(start, c.start), end: Math.min(end, clipEnd(c)), text: w.text }] : [];
  }))).sort((a, b) => a.start - b.start);
}

export const usesClonedVoice = (v: VideoProject) => v.tracks.some((t) => !t.muted && t.clips.some((c) => c.speech?.cloned));
