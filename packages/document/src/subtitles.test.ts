import { describe, expect, it } from "vitest";
import { subtitleCues } from "./srt";
import { addCue, addSubtitleTrack, charsPerLine, cueClips, defaultCueStyle, mergeCue, setCueText, setCueTimes, setCues, splitCue, styleCues, wordsToCues, wrapCue } from "./subtitles";
import { createVideoProject, normalizeTracks, splitClip, trimClip } from "./video";

const w = (start: number, end: number, text: string) => ({ start, end, text });
const style = defaultCueStyle(1920, 1080);

describe("palabras a subtítulos", () => {
  it("corta por frase, pausa y largo, sin solapes y en fotogramas exactos", () => {
    const fps = 30000 / 1001;
    const cues = wordsToCues([w(0, 0.4, "Hola"), w(0.4, 0.9, "a"), w(0.9, 1.3, "todos"), w(1.3, 2, "ustedes."), w(2.05, 2.4, "Hoy"), w(5, 5.2, "vemos")], { maxChars: 42, fps });
    expect(cues.map((c) => c.text)).toEqual(["Hola a todos ustedes.", "Hoy", "vemos"]);
    for (let i = 0; i < cues.length; i++) {
      expect(Math.abs(cues[i].start * fps - Math.round(cues[i].start * fps))).toBeLessThan(0.03);
      if (i) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end);
    }
  });
  it("no pasa de dos líneas ni de 6 segundos", () => {
    const words = Array.from({ length: 60 }, (_, i) => w(i * 0.3, i * 0.3 + 0.25, "palabra"));
    const cues = wordsToCues(words, { maxChars: 20, fps: 30 });
    for (const c of cues) {
      expect(c.text.split("\n").length).toBeLessThanOrEqual(2);
      expect(Math.max(...c.text.split("\n").map((l) => l.length))).toBeLessThanOrEqual(20);
      expect(c.end - c.start).toBeLessThanOrEqual(6.05);
    }
    expect(cues.map((c) => c.text).join(" ").split(/\s+/)).toHaveLength(60);
  });
  it("reparte las líneas y adapta el ancho al video vertical", () => {
    expect(wrapCue("una frase bastante larga para una línea", 24)).toBe("una frase bastante\nlarga para una línea");
    expect(charsPerLine(1080, 65)).toBeLessThan(charsPerLine(1920, 54));
  });
});

describe("editar líneas", () => {
  const base = () => {
    const a = addSubtitleTrack(createVideoProject());
    return { id: a.id, v: setCues(a.video, a.id, [{ start: 1, end: 3, text: "Hola mundo" }, { start: 4, end: 5, text: "Adiós" }], style) };
  };
  const list = (v: ReturnType<typeof base>["v"]) => subtitleCues(v).map((c) => [c.start, c.end, c.text]);
  const ids = (v: ReturnType<typeof base>["v"], id: string) => cueClips(v.tracks.find((t) => t.id === id)!).map((c) => c.id);

  it("tiempos sin pisar vecinas", () => {
    const { v, id } = base();
    expect(list(setCueTimes(v, ids(v, id)[0], 0.5, 9))[0]).toEqual([0.5, 4, "Hola mundo"]);
    expect(list(setCueTimes(v, ids(v, id)[1], 0, 5))[1]).toEqual([3, 5, "Adiós"]);
  });
  it("divide y une", () => {
    const { v, id } = base();
    const s = splitCue(v, ids(v, id)[0], undefined, 2.5);
    expect(list(s).slice(0, 2)).toEqual([[1, 2.5, "Hola"], [2.5, 3, "mundo"]]);
    expect(list(mergeCue(s, ids(s, id)[0]))[0]).toEqual([1, 3, "Hola mundo"]);
  });
  it("añade a mano sin solapar y estiliza toda la pista", () => {
    const { v, id } = base();
    const a = addCue(v, id, 2, style, "Nueva");
    expect(list(a.video)[1]).toEqual([3, 4, "Nueva"]);
    const st = styleCues(a.video, id, { color: "#ff0" }, 10);
    expect(cueClips(st.tracks.find((t) => t.id === id)!).every((c) => c.title!.color === "#ff0" && c.y === 10)).toBe(true);
  });
  it("respeta una pista bloqueada", () => {
    const { v, id } = base();
    const locked = { ...v, tracks: v.tracks.map((t) => (t.id === id ? { ...t, locked: true } : t)) };
    expect(addCue(locked, id, 8, style).id).toBeNull();
    expect(setCueTimes(locked, ids(v, id)[0], 0, 1)).toBe(locked);
  });
});

describe("tiempos por palabra", () => {
  const made = () => {
    const a = addSubtitleTrack(createVideoProject());
    const cues = wordsToCues([w(2, 2.4, "uno"), w(2.5, 2.9, "dos"), w(3, 3.4, "tres"), w(3.5, 3.9, "cuatro")], { maxChars: 42, fps: 30 });
    return { id: a.id, v: setCues(a.video, a.id, cues, style) };
  };
  const clips = (v: ReturnType<typeof made>["v"], id: string) => cueClips(v.tracks.find((t) => t.id === id)!);
  const words = (v: ReturnType<typeof made>["v"], id: string) => clips(v, id).map((c) => c.words?.map((x) => [x.text, Math.round((c.start + x.start) * 10) / 10]));

  it("se guardan relativos al clip y sobreviven a dividir, unir, mover bordes y cortar", () => {
    const { v, id } = made();
    expect(clips(v, id)[0].words![0]).toEqual({ text: "uno", start: 0, end: 0.4 });
    const s = splitCue(v, clips(v, id)[0].id);
    expect(words(s, id)).toEqual([[["uno", 2], ["dos", 2.5]], [["tres", 3], ["cuatro", 3.5]]]);
    expect(words(mergeCue(s, clips(s, id)[0].id), id)).toEqual(words(v, id));
    expect(words(setCueTimes(v, clips(v, id)[0].id, 1, 3.4), id)).toEqual([[["uno", 2], ["dos", 2.5], ["tres", 3]]]);
    expect(words(splitClip(v, clips(v, id)[0].id, 2.95).video, id)).toEqual([[["uno", 2], ["dos", 2.5]], [["tres", 3], ["cuatro", 3.5]]]);
    expect(words(trimClip(v, clips(v, id)[0].id, "start", 2.45), id)).toEqual([[["dos", 2.5], ["tres", 3], ["cuatro", 3.5]]]);
  });
  it("corregir una palabra los conserva; añadir palabras los descarta; se leen del archivo", () => {
    const { v, id } = made();
    const c = clips(v, id)[0];
    expect(clips(setCueText(v, c.id, "uno DOS tres cuatro"), id)[0].words![1].text).toBe("DOS");
    expect(clips(setCueText(v, c.id, "uno dos"), id)[0].words).toBeUndefined();
    expect(cueClips(normalizeTracks(v).find((t) => t.id === id)!)[0].words).toEqual(c.words);
  });
});
