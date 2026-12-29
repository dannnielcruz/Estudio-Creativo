/** Copiar, cortar y pegar clips de Video (ADR 0069). Pegar va al cabezal y conserva la separación entre clips. */
import { addTrack, clipEnd, clipFitsTrack, deleteClips, findClip, getVideo, placeClip, uid, type LutItem, type MediaItem, type VClip, type VideoProject } from "@estudio/document";
import { useApp } from "../store";
import { edit, player, useVideo } from "../video/videoStore";

interface Item { clip: VClip; trackId: string; kind: "video" | "audio" }
let board: { items: Item[]; media: Record<string, MediaItem>; luts: Record<string, LutItem> } | null = null;
export const hasClipBoard = () => board !== null;

export function videoCopy(): boolean {
  const doc = useApp.getState().doc; if (!doc) return false;
  const v = getVideo(doc);
  const items = useVideo.getState().selected.map((id) => findClip(v, id)).filter((f) => !!f).map((f) => ({ clip: f.clip, trackId: f.track.id, kind: f.track.kind }));
  if (!items.length) return false;
  const media: Record<string, MediaItem> = {}, luts: Record<string, LutItem> = {};
  for (const { clip } of items) {
    if (clip.mediaId && v.media[clip.mediaId]) media[clip.mediaId] = v.media[clip.mediaId];
    const lut = clip.lut?.id; if (lut && v.luts?.[lut]) luts[lut] = v.luts[lut];
  }
  board = { items, media, luts };
  useApp.getState().toast(items.length === 1 ? "Clip copiado." : `${items.length} clips copiados.`);
  return true;
}

export function videoCut() {
  if (!videoCopy()) return;
  const ids = useVideo.getState().selected;
  edit("Cortar clips", (v) => deleteClips(v, ids, false));
  useVideo.setState({ selected: [] });
}

/** Primer momento desde `from` en el que todos los clips caben en sus pistas sin pisar a nadie. */
function freeAt(v: VideoProject, plan: { trackId: string; offset: number; duration: number }[], from: number): number {
  let t = from;
  for (let moved = true; moved; ) {
    moved = false;
    for (const p of plan) {
      const hit = v.tracks.find((x) => x.id === p.trackId)!.clips.find((c) => c.start < t + p.offset + p.duration - 1e-4 && clipEnd(c) > t + p.offset + 1e-4);
      if (hit) { t = clipEnd(hit) - p.offset; moved = true; }
    }
  }
  return t;
}

export function videoPaste(): boolean {
  const data = board;
  if (!data || !useApp.getState().doc) return false;
  const first = Math.min(...data.items.map((i) => i.clip.start));
  const made: string[] = [];
  edit("Pegar clips", (v0) => {
    let v: VideoProject = { ...v0, media: { ...data.media, ...v0.media }, ...(Object.keys(data.luts).length ? { luts: { ...data.luts, ...v0.luts } } : {}) };
    // La pista de origen si sigue ahí y admite el clip; si no, la primera libre de candado de su tipo (o una nueva).
    const trackOf = (i: Item) => {
      const same = v.tracks.find((t) => t.id === i.trackId && !t.locked && clipFitsTrack(v, i.clip, t));
      let t = same ?? v.tracks.find((t) => !t.locked && t.kind === i.kind && clipFitsTrack(v, i.clip, t));
      if (!t) { v = addTrack(v, i.kind); t = v.tracks.filter((x) => x.kind === i.kind).at(-1)!; }
      return t.id;
    };
    const plan = data.items.map((i) => ({ item: i, trackId: trackOf(i), offset: i.clip.start - first, duration: i.clip.duration }));
    const t = freeAt(v, plan, player.time);
    for (const p of plan) {
      const copy: VClip = { ...p.item.clip, id: uid("clip"), start: t + p.offset };
      delete copy.transition;
      const next = placeClip(v, p.trackId, copy);
      if (next !== v) { v = next; made.push(copy.id); }
    }
    return made.length ? v : v0;
  });
  if (made.length) useVideo.setState({ selected: made });
  return made.length > 0;
}
