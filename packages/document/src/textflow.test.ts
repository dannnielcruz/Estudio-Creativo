import { describe, expect, it } from "vitest";
import { addLayer, createDocument, newTextLayer } from "./index";
import { chainOf, fitLength, flow, linkFrames, reflowStories, storyOf, unlinkFrame } from "./textflow";
import type { StudioDocument, TextLayer } from "./types";

// Cada carácter mide 10 px y cada línea 10 px de alto.
const heightOf = (l: TextLayer) => {
  const perLine = Math.max(1, Math.floor((l.boxWidth ?? 1000) / 10));
  return l.text.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0) * 10;
};
const frame = (text: string, o: Partial<TextLayer> = {}) => newTextLayer({ x: 0, y: 0, text, boxWidth: 100, boxHeight: 20, ...o } as never);
const texts = (d: StudioDocument) => d.layers.filter((l): l is TextLayer => l.kind === "text").map((l) => l.text);
function doc(...layers: TextLayer[]): StudioDocument {
  return layers.reduce((d, l) => addLayer(d, l, null), createDocument());
}
const story = "uno dos tres cuatro cinco seis siete ocho nueve diez";

describe("texto enlazado", () => {
  it("corta entre palabras donde se acaba el marco", () => {
    const f = frame(story);
    expect(f.text.slice(0, fitLength(f, heightOf))).toBe("uno dos tres cuatro ");
  });
  it("reparte la historia sin perder ni una letra", () => {
    const a = frame(story), b = frame(""), c = frame("");
    const d = linkFrames(linkFrames(doc(a, b, c), a.id, b.id), b.id, c.id);
    const r = reflowStories(d, d, heightOf);
    expect(texts(r).join("")).toBe(story);
    expect(texts(r)[0]).toBe("uno dos tres cuatro ");
    expect(texts(r)[1].length).toBeGreaterThan(0);
    expect(storyOf(chainOf(r, a.id)!).text).toBe(story);
    // Acortar el primer marco empuja el texto; agrandarlo lo recoge.
    const big = { ...r, layers: r.layers.map((l) => (l.id === a.id ? { ...l, boxHeight: 100 } : l)) };
    expect(texts(reflowStories(big as StudioDocument, r, heightOf))).toEqual([story, "", ""]);
  });
  it("borrar un marco conserva el texto y vuelve a enlazar", () => {
    const a = frame(story), b = frame(""), c = frame("");
    const d = reflowStories(linkFrames(linkFrames(doc(a, b, c), a.id, b.id), b.id, c.id), null, heightOf);
    const without = { ...d, layers: d.layers.filter((l) => l.id !== b.id) };
    const r = reflowStories(without, d, heightOf);
    expect(texts(r).join("")).toBe(story);
    expect(chainOf(r, a.id)!.map((l) => l.id)).toEqual([a.id, c.id]);
    const alone = reflowStories({ ...r, layers: r.layers.filter((l) => l.id !== c.id) }, r, heightOf);
    expect(texts(alone)).toEqual([story]);
  });
  it("el estilo cambiado en un marco pasa a toda la historia", () => {
    const a = frame(story), b = frame("");
    const d = reflowStories(linkFrames(doc(a, b), a.id, b.id), null, heightOf);
    const red = { ...d, layers: d.layers.map((l) => (l.id === b.id ? { ...l, color: "#ff0000" } : l)) } as StudioDocument;
    expect(reflowStories(red, d, heightOf).layers.filter((l) => l.kind === "text").map((l) => (l as TextLayer).color)).toEqual(["#ff0000", "#ff0000"]);
  });
  it("no permite ciclos y desenlazar deja cada marco con lo suyo", () => {
    const a = frame(story), b = frame("");
    const d = linkFrames(doc(a, b), a.id, b.id);
    expect(linkFrames(d, b.id, a.id)).toBe(d);
    const r = reflowStories(d, null, heightOf);
    expect(chainOf(unlinkFrame(r, a.id), a.id)).toBeNull();
    expect(texts(unlinkFrame(r, a.id))).toEqual(texts(r));
  });
  it("el último marco se queda con lo que sobra", () => {
    const [x, y] = flow([frame(story), frame("")], { text: story, runs: undefined }, heightOf);
    expect(x.text + y.text).toBe(story);
  });
});
