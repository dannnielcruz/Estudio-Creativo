/** Audio de la línea de tiempo, por tramos y a 16 kHz mono: así los cortes, la velocidad y las curvas ya van aplicados. */
import { clipEnd, clipRemapped, clipSpeed, type VClip, type VideoProject, type VTrack } from "@estudio/document";
import { mediaBlob } from "../mediaStore";
import { resampleClipAudio } from "../remapAudio";

export const RATE = 16000;

export interface Job { track: VTrack; clip: VClip }

/** Clips que suenan. `trackId` limita la escucha a una pista (p. ej. la voz, sin la música). */
export const audioJobs = (v: VideoProject, trackId: string | null): Job[] =>
  v.tracks
    .filter((t) => !t.muted && (!trackId || t.id === trackId))
    .flatMap((track) => track.clips
      .filter((c) => c.kind === "media" && c.volume > 0 && v.media[c.mediaId ?? ""]?.hasAudio && v.media[c.mediaId ?? ""].kind !== "image")
      .map((clip) => ({ track, clip })));

export const jobsEnd = (jobs: Job[]) => jobs.reduce((d, j) => Math.max(d, clipEnd(j.clip)), 0);

export function createMixer(jobs: Job[]) {
  const cache = new Map<string, Promise<AudioBuffer | null>>();
  const remapped = new Map<string, AudioBuffer>();
  const decode = (id: string) => {
    if (!cache.has(id)) {
      cache.set(id, (async () => {
        const blob = mediaBlob(id);
        if (!blob) return null;
        // Descodificar en un contexto de 16 kHz ya deja el audio remuestreado (y ocupa un tercio).
        try { return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer()); } catch { return null; }
      })());
    }
    return cache.get(id)!;
  };
  /** Mezcla [from, to) en segundos de la línea de tiempo. */
  return async function mix(from: number, to: number): Promise<Float32Array> {
    const ctx = new OfflineAudioContext(1, Math.max(1, Math.round((to - from) * RATE)), RATE);
    for (const { clip: c } of jobs) {
      if (clipEnd(c) <= from || c.start >= to) continue;
      const buf = await decode(c.mediaId!);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      const skip = Math.max(0, from - c.start);
      const when = Math.max(0, c.start - from);
      const len = Math.min(clipEnd(c), to) - Math.max(c.start, from);
      src.connect(ctx.destination);
      if (clipRemapped(c)) {
        let out = remapped.get(c.id);
        if (!out) { out = resampleClipAudio((ch, n, r) => ctx.createBuffer(ch, n, r), buf, c, RATE); remapped.set(c.id, out); }
        src.buffer = out; src.start(when, skip, len);
        continue;
      }
      const sp = clipSpeed(c);
      src.buffer = buf; src.playbackRate.value = sp;
      src.start(when, c.in + skip * sp, len * sp);
    }
    return (await ctx.startRendering()).getChannelData(0);
  };
}

const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / Math.max(1, to - from));
};

/** Muestra por la que cortar un tramo sin partir palabras: el tercio de segundo más callado de los últimos `look` segundos. */
export function quietCut(a: Float32Array, look = 8, rate = RATE): number {
  const win = Math.round(rate * 0.3), step = Math.round(rate * 0.05);
  let best = a.length, low = Infinity;
  for (let i = Math.max(0, a.length - Math.round(look * rate)); i + win <= a.length; i += step) {
    const v = rms(a, i, i + win);
    if (v <= low) { low = v; best = i + (win >> 1); }
  }
  return best;
}

/** ¿Hay algo que oír? (Whisper inventa frases cuando solo hay silencio.) */
export function isSilent(a: Float32Array, rate = RATE): boolean {
  const win = Math.round(rate * 0.3);
  for (let i = 0; i < a.length; i += win) if (rms(a, i, Math.min(a.length, i + win)) > 0.004) return false;
  return true;
}
