import { describe, expect, it } from "vitest";
import { audibleAt, createVideoProject, frameAt, flatItems, newMediaClip, newTitleClip, placeClip, addMedia, projectDuration, findClip, setClipSpeed, trimClip, type MediaItem, type VideoProject } from "./video";
import { closeSequence, nestClips, openSequence, unnestClip } from "./sequences";

const item: MediaItem = { id: "m1", kind: "video", name: "a.mp4", mime: "video/mp4", duration: 20, width: 100, height: 100, hasAudio: true, size: 1 };
const base = () => {
  let v: VideoProject = addMedia(createVideoProject(), item);
  const a = newMediaClip(item, 2, { duration: 4 }), t = newTitleClip(3, 2);
  v = placeClip(v, v.tracks[0].id, a);
  v = placeClip(v, v.tracks[1].id, t);
  return { v, a, t };
};

describe("secuencias anidadas", () => {
  it("agrupa en una secuencia que se ve y suena igual", () => {
    const { v, a, t } = base();
    const r = nestClips(v, [a.id, t.id]);
    const c = findClip(r.video, r.clipId)!.clip;
    expect([c.kind, c.start, c.duration]).toEqual(["sequence", 2, 4]);
    expect(projectDuration(r.video)).toBe(projectDuration(v));
    const items = flatItems(frameAt(r.video, 3.5));
    expect(items.map((i) => i.clip.kind)).toEqual(["media", "title"]);
    expect(items[0].sourceTime).toBeCloseTo(1.5);
    const sound = audibleAt(r.video, 3.5);
    expect(sound).toHaveLength(1);
    expect(sound[0].sourceTime).toBeCloseTo(1.5);
  });
  it("la velocidad y el recorte del clip mandan sobre lo de dentro", () => {
    const { v, a } = base();
    const r = nestClips(v, [a.id]);
    let w = setClipSpeed(r.video, r.clipId!, 2);
    expect(findClip(w, r.clipId)!.clip.duration).toBe(2);
    expect(audibleAt(w, 3)[0].sourceTime).toBeCloseTo(2);
    w = trimClip(w, r.clipId!, "start", 3);
    expect(flatItems(frameAt(w, 3.5))[0].sourceTime).toBeCloseTo(3);
  });
  it("se abre, se edita, se cierra y se deshace", () => {
    const { v, a, t } = base();
    const r = nestClips(v, [a.id, t.id]);
    const open = openSequence(r.video, findClip(r.video, r.clipId)!.clip.sequenceId!);
    expect(projectDuration(open)).toBe(4);
    const shorter = trimClip(open, a.id, "end", 3);
    const back = closeSequence(shorter);
    expect(back.seqPath).toEqual([]);
    // el título llega hasta el segundo 3, así que la secuencia dura 3
    expect(findClip(back, r.clipId)!.clip.duration).toBe(3);
    const flat = unnestClip(back, r.clipId!);
    expect(flat.ids).toHaveLength(2);
    expect(flat.video.tracks.flatMap((x) => x.clips).map((c) => c.start).sort()).toEqual([2, 3]);
  });
  it("solo sonido no se puede agrupar", () => {
    const { v } = base();
    expect(nestClips(v, []).clipId).toBeNull();
  });
});
