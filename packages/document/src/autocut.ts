/**
 * Quitar silencios (ADR 0100). Se mide el nivel del sonido en ventanas cortas, se proponen los tramos callados y,
 * si la persona los acepta, se cortan y lo que sigue se corre para cerrar el hueco.
 */
import { clipEnd, clipRemapped, clipSpeed, cropWords, findClip, normalizeTrack, splitClip, MIN_CLIP, type VClip, type VideoProject, type VTrack } from "./video";

export const LEVEL_HOP = 0.02;
export interface Span { start: number; end: number }
export interface SilenceOptions {
  /** Por debajo de este nivel (dBFS) se considera silencio. */
  threshold: number;
  /** Silencios más cortos que esto se respetan (son parte del habla). */
  minSilence: number;
  /** Aire que se deja a cada lado de lo que se oye. */
  pad: number;
}

/** Nivel RMS en dBFS de cada ventana de `LEVEL_HOP` segundos. */
export function levelsDb(samples: Float32Array, rate: number): Float32Array {
  const per = Math.max(1, Math.round(rate * LEVEL_HOP));
  const out = new Float32Array(Math.ceil(samples.length / per));
  for (let i = 0; i < out.length; i++) {
    const a = i * per, b = Math.min(samples.length, a + per);
    let s = 0; for (let j = a; j < b; j++) s += samples[j] * samples[j];
    out[i] = Math.max(-100, 10 * Math.log10(s / Math.max(1, b - a) + 1e-12));
  }
  return out;
}

/** Umbral sugerido: entre el ruido de fondo de la grabación y la voz. */
export function autoThreshold(db: Float32Array): number {
  if (!db.length) return -40;
  const s = Float32Array.from(db).sort();
  const lo = s[Math.floor(s.length * 0.1)], hi = s[Math.floor(s.length * 0.9)];
  return Math.round(Math.min(-22, Math.max(-60, lo + (hi - lo) * 0.35)));
}

/** Tramos callados, en segundos del medio. */
export function findSilences(db: Float32Array, o: SilenceOptions): Span[] {
  const out: Span[] = [];
  const total = db.length * LEVEL_HOP;
  for (let i = 0; i < db.length; ) {
    if (db[i] >= o.threshold) { i++; continue; }
    let j = i; while (j < db.length && db[j] < o.threshold) j++;
    const a = i * LEVEL_HOP, b = j * LEVEL_HOP;
    if (b - a >= o.minSilence - 1e-6) {
      // Al principio y al final del archivo no hay nada que proteger.
      const start = i === 0 ? 0 : a + o.pad, end = j === db.length ? total : b - o.pad;
      if (end - start >= MIN_CLIP) out.push({ start, end });
    }
    i = j;
  }
  return out;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Los silencios del medio que caen dentro del clip, llevados a tiempo de la línea de tiempo. */
export function clipSilences(clip: VClip, silences: Span[]): Span[] {
  if (clip.kind !== "media" || clipRemapped(clip)) return [];
  const sp = clipSpeed(clip), end = clipEnd(clip);
  const out: Span[] = [];
  for (const s of silences) {
    let a = Math.max(clip.start, clip.start + (s.start - clip.in) / sp);
    let b = Math.min(end, clip.start + (s.end - clip.in) / sp);
    // Un resto demasiado corto para ser un clip se va con el silencio.
    if (a - clip.start < MIN_CLIP) a = clip.start;
    if (end - b < MIN_CLIP) b = end;
    a = round3(a); b = round3(b);
    if (b - a < MIN_CLIP) continue;
    const prev = out[out.length - 1];
    if (prev && a - prev.end < MIN_CLIP) prev.end = b; else out.push({ start: a, end: b });
  }
  return out;
}

export interface CutResult { video: VideoProject; cuts: number; removed: number; ids: string[] }

/**
 * Quita del clip los tramos `ranges` (tiempo de la línea de tiempo, ordenados y sin solaparse) y cierra los huecos.
 * Con `shiftOthers`, lo de las otras pistas de video (títulos, subtítulos, imágenes encima) y los marcadores se
 * corren igual para seguir en su sitio. Las pistas de audio (la música) no se tocan.
 */
export function removeRanges(v: VideoProject, clipId: string, ranges: Span[], shiftOthers = true): CutResult {
  const f = findClip(v, clipId);
  if (!f || f.track.locked || !ranges.length) return { video: v, cuts: 0, removed: 0, ids: [clipId] };
  const gone = (t: number) => ranges.reduce((n, r) => n + Math.max(0, Math.min(t, r.end) - r.start), 0);
  const at = (t: number) => round3(t - gone(t));

  let cur = v, id: string | null = clipId;
  const ids: string[] = [], drop = new Set<string>();
  for (const r of ranges) {
    if (!id) break;
    const c = findClip(cur, id)!.clip;
    let inner: string = id;
    if (r.start > c.start + MIN_CLIP / 2) {
      const s = splitClip(cur, id, r.start); if (!s.newId) continue;
      cur = s.video; ids.push(id); inner = s.newId;
    }
    const rest = splitClip(cur, inner, r.end);
    cur = rest.video; drop.add(inner); id = rest.newId;
  }
  if (id) ids.push(id);

  const originalEnd = clipEnd(f.clip);
  const shift = (track: VTrack): VTrack => {
    if (track.locked) return track;
    if (track.id === f.track.id) {
      const pieces = new Set(ids);
      return { ...track, clips: track.clips.filter((c) => !drop.has(c.id)).map((c) => (pieces.has(c.id) || c.start >= originalEnd - 1e-3 ? { ...c, start: at(c.start) } : c)) };
    }
    if (!shiftOthers || track.kind !== "video") return track;
    return {
      ...track,
      clips: track.clips.flatMap((c) => {
        const start = at(c.start), duration = round3(at(clipEnd(c)) - start);
        if (duration < MIN_CLIP - 1e-6) return [];
        if (duration === c.duration) return [{ ...c, start }];
        const words = c.words && cropWords(c.words.map((w) => ({ ...w, start: at(c.start + w.start) - start, end: at(c.start + w.end) - start })), 0, duration);
        return [{ ...c, start, duration, fadeIn: Math.min(c.fadeIn, duration), fadeOut: Math.min(c.fadeOut, duration), ...(c.words ? { words } : {}) }];
      }),
    };
  };
  const tracks = cur.tracks.map((t) => normalizeTrack(shift(t)));
  const markers = shiftOthers && cur.markers ? cur.markers.map((m) => ({ ...m, t: at(m.t) })) : cur.markers;
  return { video: { ...cur, tracks, ...(markers ? { markers } : {}) }, cuts: drop.size, removed: round3(gone(originalEnd)), ids };
}
