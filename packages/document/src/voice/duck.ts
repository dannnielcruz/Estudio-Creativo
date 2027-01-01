/** Bajar la música mientras suena la voz («ducking»). */
import { clipEnd, type VideoProject, type VTrack } from "../video";

export const DEFAULT_DUCK_DB = 12;
const ATTACK = 0.15, RELEASE = 0.4;

/**
 * Factor de volumen de una pista en `t`. Solo se atenúan las pistas de audio que no son de voz:
 * baja antes de la primera palabra, se mantiene en las pausas cortas y sube con suavidad.
 */
export function duckGain(v: Pick<VideoProject, "tracks" | "duckDb">, track: VTrack, t: number): number {
  if (!v.duckDb || track.kind !== "audio" || track.voice) return 1;
  let amount = 0;
  for (const voice of v.tracks) {
    // Una voz que no se oye (silenciada, a cero o fuera por un solo) no baja la música.
    if (!voice.voice || voice.muted || voice.volume === 0 || (v.tracks.some((t) => t.solo) && !voice.solo)) continue;
    for (const c of voice.clips) {
      const before = c.start - t, after = t - clipEnd(c);
      const a = before <= 0 && after <= 0 ? 1 : before > 0 ? 1 - before / ATTACK : 1 - after / RELEASE;
      if (a > amount) amount = a;
    }
  }
  return 10 ** ((-v.duckDb * amount) / 20);
}
