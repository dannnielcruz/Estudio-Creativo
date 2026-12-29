import { describe, expect, it } from "vitest";
import { angleOffsets, createMulticam, sanitizeMulticam, switchAngle, syncLag } from "./multicam";
import { addMedia, createVideoProject, findClip, normalizeTracks, removeMedia, type MediaItem } from "./video";

const media = (id: string, duration: number): MediaItem => ({ id, kind: "video", name: `${id}.mp4`, mime: "video/mp4", duration, width: 640, height: 360, hasAudio: true, size: 1 });
const project = () => addMedia(addMedia(createVideoProject(30), media("a", 10)), media("b", 12));
const clips = (v: ReturnType<typeof project>) => v.tracks.flatMap((t) => t.clips);

describe("multicámara", () => {
  it("sincroniza por el sonido: la segunda empezó a grabar 3 s antes", () => {
    const event = Array.from({ length: 800 }, (_, i) => Math.abs(Math.sin(i * i * 0.013)));
    const a = event.slice(150, 650), b = event.slice(0, 650);
    expect(syncLag(a, b, 400)).toBe(150);
    expect(syncLag(b, a, 400)).toBe(-150);
    expect(angleOffsets([0, 3, -1])).toEqual([1, 4, 0]);
  });
  it("crea imagen y sonido, y cambiar de cámara corta y conserva el instante", () => {
    const made = createMulticam(project(), [{ mediaId: "a", offset: 0 }, { mediaId: "b", offset: 3 }], 0);
    expect(clips(made.video)).toHaveLength(2);
    expect(findClip(made.video, made.clipId)!.clip).toMatchObject({ duration: 9, volume: 0 });
    const s = switchAngle(made.video, made.clipId!, 4, 1);
    expect(findClip(s.video, s.clipId)!.clip).toMatchObject({ start: 4, in: 7, mediaId: "b", multicam: { active: 1 } });
    expect(findClip(s.video, made.clipId)!.clip).toMatchObject({ duration: 4, mediaId: "a" });
    const back = switchAngle(s.video, s.clipId, 4, 0);
    expect(findClip(back.video, back.clipId)!.clip).toMatchObject({ in: 4, mediaId: "a" });
  });
  it("se guarda con el clip y quitar un medio lo saca de las cámaras", () => {
    const made = createMulticam(project(), [{ mediaId: "a", offset: 0 }, { mediaId: "b", offset: 3 }], 0);
    const read = normalizeTracks({ tracks: made.video.tracks }, 30, made.video.media);
    expect(read.flatMap((t) => t.clips).find((c) => c.multicam)!.multicam!.angles).toHaveLength(2);
    expect(clips(removeMedia(made.video, "b")).some((c) => c.multicam)).toBe(false);
    expect(sanitizeMulticam({ angles: [{ mediaId: "a", offset: 0 }] })).toBeUndefined();
  });
});
