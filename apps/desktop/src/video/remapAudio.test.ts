import { describe, expect, it } from "vitest";
import { newMediaClip, setClipReverse, findClip, createVideoProject, addMedia, placeClip } from "@estudio/document";
import { resampleClipAudio } from "./remapAudio";

const fakeBuf = (data: Float32Array, rate: number) => ({ numberOfChannels: 1, sampleRate: rate, getChannelData: () => data }) as unknown as AudioBuffer;
const make = (ch: number, len: number, rate: number) => { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: rate, getChannelData: (i: number) => d[i] } as unknown as AudioBuffer; };

describe("audio remapeado", () => {
  it("invertir un clip da el audio en orden contrario", () => {
    const rate = 100; const src = Float32Array.from({ length: 400 }, (_, i) => i / 400); // rampa 0..1 en 4 s
    let v = createVideoProject(30);
    v = addMedia(v, { id: "m", kind: "audio", name: "a.mp3", mime: "audio/mpeg", duration: 4, width: 0, height: 0, hasAudio: true, size: 1 });
    v = placeClip(v, v.tracks[2].id, newMediaClip(v.media.m, 0));
    const id = v.tracks[2].clips[0].id; const c = findClip(setClipReverse(v, id, true), id)!.clip;
    const out = resampleClipAudio(make, fakeBuf(src, rate), c, rate).getChannelData(0);
    expect(out[0]).toBeGreaterThan(0.98); expect(out[399]).toBeLessThan(0.02); expect(out[200]).toBeCloseTo(0.5, 1);
  });
});
