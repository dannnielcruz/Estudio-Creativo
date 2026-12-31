/** Edición anidada: agrupar clips en una secuencia, abrirla para editarla, cerrarla y deshacerla. */
import { uid } from "./ids";
import { MAX_NESTING, clipEnd, clipSpeed, findClip, newTrack, tracksDuration, type VClip, type VideoProject, type VSequence, type VTrack } from "./video";

const EPS = 1e-4;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const overlaps = (t: VTrack, start: number, end: number) => t.clips.some((c) => c.start < end - EPS && clipEnd(c) > start + EPS);

function depthOf(v: VideoProject, c: VClip, level = 0): number {
  const seq = c.sequenceId ? v.sequences?.[c.sequenceId] : undefined;
  if (!seq || level > MAX_NESTING) return 0;
  return 1 + Math.max(0, ...seq.tracks.flatMap((t) => t.clips.map((x) => depthOf(v, x, level + 1))));
}

/** Pone las pistas nuevas donde toca: las de video encima de `above`, las de audio al final. */
function withTrack(tracks: VTrack[], track: VTrack, above?: string): VTrack[] {
  if (track.kind === "audio") return [...tracks, track];
  const at = above ? tracks.findIndex((t) => t.id === above) : tracks.map((t) => t.kind).lastIndexOf("video");
  return [...tracks.slice(0, at + 1), track, ...tracks.slice(at + 1)];
}

/** Mete los clips elegidos en una secuencia nueva y deja en su lugar un solo clip. */
export function nestClips(v: VideoProject, ids: string[], name?: string): { video: VideoProject; clipId: string | null } {
  const set = new Set(ids);
  const picked = v.tracks.filter((t) => !t.locked).map((t) => ({ track: t, clips: t.clips.filter((c) => set.has(c.id)) })).filter((p) => p.clips.length);
  const all = picked.flatMap((p) => p.clips);
  const host = picked.filter((p) => p.track.kind === "video");
  if (!host.length || all.some((c) => depthOf(v, c) >= MAX_NESTING - 1)) return { video: v, clipId: null };
  const start = Math.min(...all.map((c) => c.start)), end = Math.max(...all.map(clipEnd));
  const n = Object.keys(v.sequences ?? {}).length + 1;
  const seq: VSequence = {
    id: uid("seq"), name: name ?? `Secuencia ${n}`,
    tracks: picked.map(({ track, clips }, i) => ({ ...track, id: uid("trk"), name: `${track.kind === "video" ? "V" : "A"}${picked.slice(0, i + 1).filter((p) => p.track.kind === track.kind).length}`, locked: false, clips: clips.map((c) => ({ ...c, start: round3(c.start - start) })) })),
  };
  const clip: VClip = { id: uid("clip"), kind: "sequence", sequenceId: seq.id, mediaId: null, name: seq.name, start: round3(start), duration: round3(end - start), in: 0, volume: 1, fadeIn: 0, fadeOut: 0, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0 };
  let tracks = v.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => !set.has(c.id)) }));
  const lowest = tracks.find((t) => t.id === host[0].track.id)!;
  if (overlaps(lowest, start, end)) {
    const extra = { ...newTrack("video", tracks.filter((t) => t.kind === "video").length + 1), clips: [clip] };
    tracks = withTrack(tracks, extra, lowest.id);
  } else tracks = tracks.map((t) => (t.id === lowest.id ? { ...t, clips: [...t.clips, clip] } : t));
  return { video: { ...v, tracks, sequences: { ...v.sequences, [seq.id]: seq } }, clipId: clip.id };
}

/** Devuelve a la línea de tiempo lo que se ve del clip de secuencia (recortado a su tramo). */
export function unnestClip(v: VideoProject, clipId: string): { video: VideoProject; ids: string[] } {
  const f = findClip(v, clipId);
  const seq = f?.clip.sequenceId ? v.sequences?.[f.clip.sequenceId] : undefined;
  if (!f || !seq || f.track.locked) return { video: v, ids: [] };
  const c = f.clip, sp = clipSpeed(c), from = c.in, to = c.in + c.duration * sp;
  const ids: string[] = [];
  let tracks = v.tracks.map((t) => ({ ...t, clips: t.clips.filter((x) => x.id !== clipId) }));
  let above = f.track.id;
  for (const inner of seq.tracks) {
    const clips = inner.clips.flatMap((x): VClip[] => {
      const a = Math.max(x.start, from), b = Math.min(clipEnd(x), to);
      if (b - a < 0.05) return [];
      const speed = round3(clipSpeed(x) * sp);
      const id = uid("clip"); ids.push(id);
      const { speed: _s, ...rest } = x; void _s;
      return [{ ...rest, id, start: round3(c.start + (a - from) / sp), duration: round3((b - a) / sp), in: round3(x.kind === "title" || x.kind === "adjust" ? x.in : x.in + (a - x.start) * clipSpeed(x)), ...(x.kind !== "title" && x.kind !== "adjust" && speed !== 1 ? { speed } : {}) }];
    });
    if (!clips.length) continue;
    const fits = (t: VTrack) => t.kind === inner.kind && !t.locked && clips.every((x) => !overlaps(t, x.start, clipEnd(x)));
    // Video: solo por encima de la pista anterior, para conservar el orden de dibujo.
    const at = tracks.findIndex((t) => t.id === above);
    const host = inner.kind === "video" ? tracks.slice(above === f.track.id && !ids.some((i) => tracks[at]?.clips.some((x) => x.id === i)) ? at : at + 1).find(fits) : tracks.find(fits);
    if (host) tracks = tracks.map((t) => (t.id === host.id ? { ...t, clips: [...t.clips, ...clips] } : t));
    const target = host ?? { ...newTrack(inner.kind, tracks.filter((t) => t.kind === inner.kind).length + 1), clips };
    if (!host) tracks = withTrack(tracks, target, above);
    if (inner.kind === "video") above = target.id;
  }
  // La secuencia se conserva: puede haber otras copias y así deshacer es seguro.
  return { video: { ...v, tracks }, ids };
}

/** Abre una secuencia: sus pistas pasan a ser las que se editan y las de fuera se guardan en su sitio. */
export function openSequence(v: VideoProject, id: string): VideoProject {
  const seq = v.sequences?.[id];
  if (!seq || v.seqPath?.includes(id)) return v;
  return { ...v, tracks: seq.tracks, sequences: { ...v.sequences, [id]: { ...seq, tracks: v.tracks } }, seqPath: [...(v.seqPath ?? []), id] };
}

/** Cierra la secuencia abierta y vuelve un nivel arriba; los clips que la usan se ajustan a su nueva duración. */
export function closeSequence(v: VideoProject): VideoProject {
  const id = v.seqPath?.at(-1);
  const held = id ? v.sequences?.[id] : undefined;
  if (!id || !held) return v;
  const inner = v.tracks, length = tracksDuration(inner);
  const tracks = held.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => {
      if (c.sequenceId !== id) return c;
      const max = round3(Math.max(0.1, (length - c.in) / clipSpeed(c)));
      return c.duration > max ? { ...c, duration: max, fadeIn: Math.min(c.fadeIn, max), fadeOut: Math.min(c.fadeOut, max) } : c;
    }),
  }));
  return { ...v, tracks, sequences: { ...v.sequences, [id]: { ...held, tracks: inner } }, seqPath: v.seqPath!.slice(0, -1) };
}

/** Nombre de la secuencia que se está editando, o null si es la principal. */
export const openSequenceName = (v: VideoProject): string | null => (v.seqPath?.length ? (v.sequences?.[v.seqPath.at(-1)!]?.name ?? null) : null);
