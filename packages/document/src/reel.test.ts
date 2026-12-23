import { describe, expect, it } from "vitest";
import {
  activeWord, addRampPoint, applyZoom, captionWords, clipBeatTimes, clipMotion, createVideoProject, curveValue, detectBeats, frameAt, moveRampPoint,
  newTitleClip, normalizeTracks, placeClip, snapPoints, splitClip, createDocument, openProject, updateVideo, writeProjectPackage,
} from "./index";

/** Clics cada 0,5 s (120 ppm) durante 12 s. */
function clicks(rate = 8000, every = 0.5, secs = 12) {
  const a = new Float32Array(rate * secs);
  for (let t = 0.25; t < secs; t += every) for (let i = 0; i < 200; i++) a[Math.round(t * rate) + i] = Math.sin(i) * (1 - i / 200);
  return a;
}

describe("efectos de reel", () => {
  it("encuentra los golpes de una pista regular y calla si no hay pulso", () => {
    const r = detectBeats(clicks(), 8000);
    expect(r.bpm).toBe(120);
    expect(r.beats.length).toBeGreaterThanOrEqual(22);
    for (const b of r.beats) expect(Math.abs(((b - 0.25 + 0.25) % 0.5) - 0.25)).toBeLessThan(0.04);
    expect(detectBeats(new Float32Array(80000), 8000).beats).toEqual([]);
  });

  it("los golpes siguen al clip y sirven de imán", () => {
    let v = createVideoProject();
    const c = { ...newTitleClip(2, 4), kind: "media" as const, title: undefined, in: 1, beats: [0.5, 1.5, 2.5] };
    v = { ...v, tracks: v.tracks.map((t, i) => (i === 0 ? { ...t, clips: [c] } : t)) };
    expect(clipBeatTimes(c)).toEqual([2.5, 3.5]);
    expect(snapPoints(v, 0)).toContain(3.5);
  });

  it("usa los tiempos de la transcripción y, si no cuadran, los reparte", () => {
    const c = newTitleClip(0, 3, { text: "hola a todos" }, { words: [{ start: 0.1, end: 0.5, text: "hola" }, { start: 0.6, end: 0.7, text: "a" }, { start: 1, end: 2, text: "todos" }] });
    expect(captionWords(c).map((w) => w.approx)).toEqual([false, false, false]);
    expect(activeWord(captionWords(c), 0.65)).toBe(1);
    const aprox = captionWords({ ...c, words: undefined });
    expect(aprox.every((w) => w.approx)).toBe(true);
    expect(aprox[2].end).toBeCloseTo(3, 2);
  });

  it("la entrada solo actúa al principio", () => {
    const c = { enter: { type: "subir" as const, duration: 0.5 }, loop: undefined };
    expect(clipMotion(c, 0).alpha).toBe(0);
    expect(clipMotion(c, 0.6)).toMatchObject({ alpha: 1, dy: 0 });
  });

  it("el punch-in crea fotogramas de escala y se puede quitar", () => {
    const c = newTitleClip(0, 4);
    const z = applyZoom(c, "golpe", 1);
    expect(z.keys!.scale!.map((k) => [k.t, k.v])).toEqual([[0, 1], [1, 1], [1.12, 1.25]]);
    expect(applyZoom(z, "quitar").keys).toBeUndefined();
  });

  it("los puntos de la rampa no se cruzan", () => {
    const pts = addRampPoint(undefined, (x) => curveValue(undefined, x));
    expect(pts).toEqual([[0.5, 0.5]]);
    expect(moveRampPoint([[0.3, 0.2], [0.6, 0.7]], 0, 0.9, 0.9)[0]).toEqual([0.57, 0.7]);
  });

  it("guarda los efectos, no repite la entrada al cortar y el destello oculta la primera mitad", () => {
    let v = createVideoProject();
    const c = newTitleClip(0, 4, {}, { caption: { anim: "resaltar", color: "#ff0000" }, enter: { type: "salto", duration: 0.4 }, loop: "latido" });
    v = placeClip(v, v.tracks[0].id, c);
    const back = normalizeTracks({ tracks: JSON.parse(JSON.stringify(v.tracks)) })[0].clips[0];
    expect(back).toMatchObject({ caption: c.caption, enter: c.enter, loop: "latido" });
    expect(splitClip(v, c.id, 2).video.tracks[0].clips[1].enter).toBeUndefined();
    const flash = { ...v, tracks: v.tracks.map((t, i) => (i === 0 ? { ...t, clips: [{ ...c, transition: { type: "flash" as const, duration: 1 } }] } : t)) };
    expect(frameAt(flash, 0.2)[0].alpha).toBe(0);
  });
});

describe("efectos de reel en el archivo .estudio", () => {
  it("guardar y reabrir conserva animaciones, golpes y transición", async () => {
    const doc = createDocument({ width: 1080, height: 1920 });
    const next = updateVideo(doc, (v) => {
      const a = newTitleClip(0, 4, { text: "uno dos" }, { caption: { anim: "una", color: "#00ff00" }, enter: { type: "subir", duration: 0.4 }, loop: "flotar" });
      const b = { ...newTitleClip(4, 4), kind: "media" as const, title: undefined, beats: [0.5, 1], transition: { type: "iris" as const, duration: 0.5 } };
      return { ...v, tracks: v.tracks.map((t, i) => (i === 0 ? { ...t, clips: [a, { ...b, start: 3.5 }] } : t)) };
    });
    const back = await openProject((await writeProjectPackage(next)).bytes);
    const [a, b] = back.doc.timeline.tracks[0].clips;
    expect(a).toMatchObject({ caption: { anim: "una", color: "#00ff00" }, enter: { type: "subir", duration: 0.4 }, loop: "flotar" });
    expect(b).toMatchObject({ beats: [0.5, 1], transition: { type: "iris", duration: 0.5 } });
  });
});
