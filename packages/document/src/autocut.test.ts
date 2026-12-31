import { describe, expect, it } from "vitest";
import { autoThreshold, clipSilences, findSilences, levelsDb, removeRanges } from "./autocut";
import { createVideoProject, newMediaClip, newTitleClip, placeClip, type MediaItem } from "./video";

const rate = 8000;
/** Tono en los tramos dados y casi nada en el resto. */
function sound(seconds: number, loud: [number, number][]) {
  const out = new Float32Array(seconds * rate);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] = (loud.some(([a, b]) => t >= a && t < b) ? 0.4 : 0.001) * Math.sin(i * 0.7);
  }
  return out;
}
const media: MediaItem = { id: "m", kind: "video", name: "toma.mp4", mime: "video/mp4", duration: 10, width: 640, height: 360, hasAudio: true, size: 1 };

describe("silencios", () => {
  it("propone los tramos callados dejando aire alrededor de la voz", () => {
    const db = levelsDb(sound(10, [[0, 2], [4, 6], [6.2, 8]]), rate);
    const thr = autoThreshold(db);
    expect(thr).toBeGreaterThan(-60);
    const s = findSilences(db, { threshold: thr, minSilence: 0.5, pad: 0.1 });
    expect(s).toHaveLength(2);
    expect(s[0].start).toBeCloseTo(2.1, 1);
    expect(s[0].end).toBeCloseTo(3.9, 1);
    expect(s[1].end).toBeCloseTo(10, 1); // al final del archivo no se deja aire
  });

  it("los lleva al tiempo de la línea según el recorte y la velocidad del clip", () => {
    const c = newMediaClip(media, 5, { in: 1, duration: 4, speed: 2 });
    expect(clipSilences(c, [{ start: 3, end: 5 }])).toEqual([{ start: 6, end: 7 }]);
    expect(clipSilences({ ...c, reverse: true }, [{ start: 3, end: 5 }])).toEqual([]);
  });

  it("corta, cierra los huecos y corre títulos y marcadores, sin tocar la música", () => {
    let v = createVideoProject(30, { m: media, a: { ...media, id: "a", kind: "audio" } });
    const clip = newMediaClip(media, 0);
    v = placeClip(v, v.tracks[0].id, clip);
    v = placeClip(v, v.tracks[1].id, newTitleClip(5, 2));
    v = placeClip(v, v.tracks[2].id, newMediaClip(v.media.a, 0));
    v = { ...v, markers: [{ id: "k", t: 9, name: "fin", color: "#fff" }] };
    const r = removeRanges(v, clip.id, [{ start: 2, end: 4 }, { start: 8, end: 9 }]);
    expect(r.cuts).toBe(2);
    expect(r.removed).toBe(3);
    const main = r.video.tracks[0].clips;
    expect(main.map((c) => [c.start, c.duration, c.in])).toEqual([[0, 2, 0], [2, 4, 4], [6, 1, 9]]);
    expect(r.video.tracks[1].clips[0]).toMatchObject({ start: 3, duration: 2 });
    expect(r.video.tracks[2].clips[0].duration).toBe(10);
    expect(r.video.markers![0].t).toBe(6);
    expect(removeRanges(v, clip.id, [{ start: 0, end: 1 }], false).video.tracks[1].clips[0].start).toBe(5);
  });
});
