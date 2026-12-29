import { describe, expect, it } from "vitest";
import { importSubtitles, subtitleCues, formatSrt } from "./srt";
import { mergeCue, splitCue } from "./subtitles";
import { createVideoProject } from "./video";
import { addNode, createUiData, newUiNode, updateNode, patchUiNode, textToHtml } from "./ui";

const red = [{ start: 0, end: 4, color: "#ff0000" }];

describe("tramos en UI/Web", () => {
  const node = () => newUiNode("text", { text: "Hola mundo", fill: "#111111", runs: red });
  it("siguen al texto y ceden ante un cambio a todo el nodo", () => {
    expect(patchUiNode(node(), { text: "¡Hola mundo" }).runs).toEqual([{ start: 0, end: 5, color: "#ff0000" }]);
    expect(patchUiNode(node(), { fill: "#00ff00" }).runs).toBeUndefined();
    expect(patchUiNode(node(), { runs: [] }).runs).toBeUndefined();
  });
  it("updateNode los ajusta al escribir", () => {
    const n = node();
    const ui = addNode(createUiData(), n, null);
    expect(updateNode(ui, n.id, { text: "Oh, Hola mundo" }).nodes[n.id].runs).toEqual([{ start: 0, end: 8, color: "#ff0000" }]);
  });
  it("el HTML lleva un span por tramo y escapa el texto", () => {
    expect(textToHtml({ ...node(), text: "Ho<a mundo" })).toBe('<span style="color: #ff0000">Ho&lt;a</span> mundo');
  });
});

describe("tramos en subtítulos", () => {
  const project = () => {
    const v = importSubtitles(createVideoProject(), [{ start: 0, end: 4, text: "Hola mundo" }], 1080);
    const track = v.tracks.find((t) => t.subtitles)!;
    track.clips[0].title!.runs = [{ start: 5, end: 10, bold: false }];
    return { v, id: track.clips[0].id };
  };
  it("dividir y unir conserva cada letra con su estilo", () => {
    const { v, id } = project();
    const split = splitCue(v, id);
    const [a, b] = split.tracks.find((t) => t.subtitles)!.clips;
    expect(a.title!.runs).toBeUndefined();
    expect(b.title!.runs).toEqual([{ start: 0, end: 5, bold: false }]);
    const merged = mergeCue(split, a.id).tracks.find((t) => t.subtitles)!.clips[0];
    expect(merged.title!.runs).toEqual([{ start: 5, end: 10, bold: false }]);
  });
  it("el SRT lleva las etiquetas estándar", () => {
    const { v } = project();
    v.tracks.find((t) => t.subtitles)!.clips[0].title!.runs = [{ start: 0, end: 4, color: "#ff0000", italic: true }];
    expect(formatSrt(subtitleCues(v))).toContain('<i><font color="#ff0000">Hola</font></i> mundo');
  });
});
