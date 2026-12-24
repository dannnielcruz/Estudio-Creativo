import { describe, expect, it } from "vitest";
import { createDocument } from "../document";
import { openProject } from "../project/open";
import { writeProjectPackage } from "../project/package";
import { audibleAt, getVideo, updateVideo, type MediaItem } from "../video";
import { joinSpeech, wavBytes } from "./audio";
import { duckGain } from "./duck";
import { voiceCacheKey, type VoiceLine } from "./script";
import { arrangeVoice, lineClip, lineState, removeLineAudio, setLineAudio, timelineWords, usesClonedVoice, voiceTrack } from "./timeline";

const line = (id: string, over: Partial<VoiceLine> = {}): VoiceLine => ({ id, text: `frase ${id}`, voice: "p1", speed: 1, pitch: 0, pauseAfter: 0.5, ...over });
const audio = (id: string, duration: number): MediaItem => ({ id, kind: "audio", name: `${id}.wav`, mime: "audio/wav", duration, width: 0, height: 0, hasAudio: true, size: 10 });
const speech = (l: VoiceLine) => ({ lineId: l.id, key: voiceCacheKey(l, "motor"), engine: "motor", voice: l.voice, cloned: true });

const lines = [line("a"), line("b"), line("c")];
function scripted() {
  let v = getVideo(createDocument({ width: 100, height: 100 }));
  for (const [i, d] of [[2, 1], [0, 2], [1, 3]]) // en desorden a propósito
    v = setLineAudio(v, lines, lines[i], audio(`m${i}`, d), speech(lines[i]), [{ start: 0.1, end: 0.4, text: lines[i].id }], 4);
  return v;
}
const starts = (v: ReturnType<typeof scripted>) => lines.map((l) => lineClip(v, l.id)?.start);

describe("pista de voz", () => {
  it("coloca las frases en el orden del guion con sus pausas", () => {
    const v = scripted();
    expect(starts(v)).toEqual([4, 6.5, 10]);
    expect(voiceTrack(v)!.name).toBe("Voz");
  });
  it("regenerar una frase solo cambia su audio y recorre las siguientes", () => {
    const v = scripted();
    const changed = { ...lines[0], text: "otra cosa" };
    expect(lineState(v, changed, "motor")).toBe("cambio");
    expect(lineState(v, lines[1], "motor")).toBe("lista");
    const next = setLineAudio(v, [changed, lines[1], lines[2]], changed, audio("nuevo", 3), speech(changed), undefined, 0);
    expect(starts(next)).toEqual([4, 7.5, 11]);
    expect(Object.keys(next.media).sort()).toEqual(["m1", "m2", "nuevo"]);
    expect(lineClip(next, "b")!.id).toBe(lineClip(v, "b")!.id);
  });
  it("cambiar solo la pausa mueve sin regenerar; quitar el audio limpia el medio", () => {
    const v = scripted();
    const paused = [{ ...lines[0], pauseAfter: 2 }, lines[1], lines[2]];
    expect(lineState(v, paused[0], "motor")).toBe("lista");
    expect(starts(arrangeVoice(v, paused))).toEqual([4, 8, 11.5]);
    const gone = removeLineAudio(v, "b");
    expect(gone.media.m1).toBeUndefined();
    expect(lineState(gone, lines[1], "motor")).toBe("vacia");
  });
  it("da las palabras en tiempos de la línea de tiempo", () => {
    expect(timelineWords(scripted()).map((w) => [w.text, +w.start.toFixed(2)])).toEqual([["a", 4.1], ["b", 6.6], ["c", 10.1]]);
    expect(usesClonedVoice(scripted())).toBe(true);
  });
});

describe("ducking", () => {
  it("baja la música con rampa y no toca la voz", () => {
    let v = { ...scripted(), duckDb: 20 };
    const music = v.tracks.find((t) => t.kind === "audio" && !t.voice)!;
    expect(duckGain(v, music, 0)).toBe(1);
    expect(duckGain(v, music, 5)).toBeCloseTo(0.1);
    expect(duckGain(v, music, 3.925)).toBeCloseTo(10 ** -0.5);
    expect(duckGain(v, voiceTrack(v)!, 5)).toBe(1);
    expect(duckGain({ ...v, duckDb: undefined }, music, 5)).toBe(1);
    v = { ...v, media: { ...v.media, song: audio("song", 20) }, tracks: v.tracks.map((t) => (t.id === music.id ? { ...t, clips: [{ ...voiceTrack(v)!.clips[0], id: "mus", mediaId: "song", start: 0, duration: 20, speech: undefined }] } : t)) };
    expect(audibleAt(v, 5).find((a) => a.clip.id === "mus")!.gain).toBeCloseTo(0.1);
  });
});

describe("el proyecto conserva la voz", () => {
  it("guarda guion, permisos, pista, palabras y audio", async () => {
    let doc = createDocument({ width: 100, height: 100 });
    doc = updateVideo(doc, () => ({ ...scripted(), duckDb: 12 }));
    const person = { id: "p1", name: "Yo", person: "Dani", date: 1, statement: "sí", referenceMediaId: "m0" };
    doc = { ...doc, voice: { lines, voices: [person, { ...person, id: "sin-permiso", statement: "" }] } };
    const { bytes } = await writeProjectPackage(doc, { media: Object.fromEntries(Object.keys(doc.timeline.media).map((id) => [id, new Uint8Array([1, 2, 3])])) });
    const back = (await openProject(bytes)).doc;
    expect(back.voice!.lines).toEqual(lines);
    expect(back.voice!.voices.map((p) => p.id)).toEqual(["p1"]);
    expect(back.timeline.duckDb).toBe(12);
    const v = getVideo(back);
    expect(lineState(v, lines[0], "motor")).toBe("lista");
    expect(lineClip(v, "a")!.words).toEqual([{ start: 0.1, end: 0.4, text: "a" }]);
  });
});

describe("audio", () => {
  it("une trozos con silencio y escribe WAV", () => {
    const part = (n: number) => ({ samples: new Float32Array(n).fill(0.5), rate: 10, words: [{ start: 0, end: 0.5, text: "x" }] });
    const out = joinSpeech([{ speech: part(10), pauseAfter: 1 }, { speech: part(10), pauseAfter: 3 }]);
    expect(out.samples.length).toBe(30);
    expect(out.words!.map((w) => w.start)).toEqual([0, 2]);
    expect(wavBytes(out.samples, 10).length).toBe(44 + 60);
  });
});
