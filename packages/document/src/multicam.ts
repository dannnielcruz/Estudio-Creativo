/**
 * Multicámara: un solo clip en la pista que sabe qué otras cámaras grabaron lo mismo. Cambiar de cámara
 * corta en el cabezal y pone el otro medio desde el mismo instante real.
 */
import { uid } from "./ids";
import { MIN_CLIP, addTrack, clipEnd, findClip, newMediaClip, splitClip, type MediaItem, type VClip, type VideoProject } from "./video";

export interface MulticamAngle { mediaId: string; /** segundos del medio en que ocurre el instante cero del grupo */ offset: number }
export interface ClipMulticam { angles: MulticamAngle[]; active: number }

export const MAX_ANGLES = 9;

export function sanitizeMulticam(raw: unknown): ClipMulticam | undefined {
  const r = raw as { angles?: unknown; active?: unknown } | null;
  if (!r || !Array.isArray(r.angles)) return undefined;
  const angles = r.angles
    .filter((a: any) => a && typeof a.mediaId === "string" && typeof a.offset === "number" && Number.isFinite(a.offset))
    .slice(0, MAX_ANGLES).map((a: any) => ({ mediaId: a.mediaId, offset: Math.max(0, a.offset) }));
  if (angles.length < 2) return undefined;
  const active = typeof r.active === "number" && r.active >= 0 && r.active < angles.length ? Math.floor(r.active) : 0;
  return { angles, active };
}

/**
 * Cuánto más adentro de `b` está lo que suena en `a` (en muestras): b[n + lag] ≈ a[n].
 * `a` y `b` son envolventes de volumen; devuelve 0 si no se parecen lo suficiente.
 */
export function syncLag(a: ArrayLike<number>, b: ArrayLike<number>, maxLag: number): number {
  const center = (v: ArrayLike<number>) => {
    let m = 0; for (let i = 0; i < v.length; i++) m += v[i]; m /= v.length || 1;
    return Float64Array.from({ length: v.length }, (_, i) => v[i] - m);
  };
  const x = center(a), y = center(b);
  const min = Math.min(100, Math.floor(Math.min(x.length, y.length) / 2));
  let best = 0, score = 0.2;
  for (let lag = -Math.min(maxLag, x.length); lag <= Math.min(maxLag, y.length); lag++) {
    const from = Math.max(0, -lag), to = Math.min(x.length, y.length - lag);
    if (to - from < min) continue;
    let xy = 0, xx = 0, yy = 0;
    for (let i = from; i < to; i++) { const p = x[i], q = y[i + lag]; xy += p * q; xx += p * p; yy += q * q; }
    const r = xx && yy ? xy / Math.sqrt(xx * yy) : 0;
    if (r > score) { score = r; best = lag; }
  }
  return best;
}

/** Desfases de cada cámara (s) respecto a la primera, llevados a que ninguno sea negativo. */
export function angleOffsets(lags: number[]): number[] {
  const low = Math.min(...lags);
  return lags.map((l) => Math.round((l - low) * 1000) / 1000);
}

/**
 * Crea el clip multicámara en `start`: la imagen (sin sonido) en una pista de video y el sonido de la primera
 * cámara en una de audio, para que no salte al cambiar de cámara.
 */
export function createMulticam(v: VideoProject, angles: MulticamAngle[], start: number): { video: VideoProject; clipId: string | null } {
  const items = angles.map((a) => v.media[a.mediaId]);
  if (angles.length < 2 || angles.length > MAX_ANGLES || items.some((m) => !m || m.kind !== "video")) return { video: v, clipId: null };
  const duration = Math.min(...angles.map((a, i) => items[i].duration - a.offset));
  if (duration < MIN_CLIP) return { video: v, clipId: null };
  const main = items[0] as MediaItem;
  const clip = newMediaClip(main, start, { duration, in: angles[0].offset, volume: 0, name: "Multicámara", multicam: { angles, active: 0 } });
  const free = (t: VideoProject["tracks"][number]) => !t.locked && !t.subtitles && !t.voice && !t.clips.some((c) => c.start < start + duration - 0.05 && clipEnd(c) > start + 0.05);
  const place = (p: VideoProject, kind: "video" | "audio", c: VClip) => {
    let q = p;
    if (!q.tracks.some((t) => t.kind === kind && free(t))) q = addTrack(q, kind);
    const track = q.tracks.find((t) => t.kind === kind && free(t))!;
    return { ...q, tracks: q.tracks.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, c].sort((a, b) => a.start - b.start) } : t)) };
  };
  let video = place(v, "video", clip);
  if (main.hasAudio) video = place(video, "audio", newMediaClip(main, start, { id: uid("clip"), duration, in: angles[0].offset, name: "Sonido multicámara" }));
  return { video, clipId: clip.id };
}

/** Desde `t` muestra la cámara `angle`: corta el clip ahí (o lo cambia entero si `t` está en su comienzo). */
export function switchAngle(v: VideoProject, clipId: string, t: number, angle: number): { video: VideoProject; clipId: string } {
  const f = findClip(v, clipId);
  const mc = f?.clip.multicam;
  if (!f || f.track.locked || !mc || !mc.angles[angle] || angle === mc.active) return { video: v, clipId };
  let video = v, id = clipId;
  if (t > f.clip.start + MIN_CLIP && t < clipEnd(f.clip) - MIN_CLIP) {
    const r = splitClip(v, clipId, t);
    if (r.newId) { video = r.video; id = r.newId; }
  }
  const target = findClip(video, id)!.clip;
  const next: VClip = {
    ...target, mediaId: mc.angles[angle].mediaId, multicam: { ...mc, active: angle },
    in: Math.max(0, Math.round((target.in - mc.angles[mc.active].offset + mc.angles[angle].offset) * 1000) / 1000),
  };
  // La estabilización se midió sobre la otra cámara.
  delete next.stabilize;
  return { video: { ...video, tracks: video.tracks.map((tr) => ({ ...tr, clips: tr.clips.map((c) => (c.id === id ? next : c)) })) }, clipId: id };
}
