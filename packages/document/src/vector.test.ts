import { describe, expect, it } from "vitest";
import {
  addArtboard, addLayer, alignLayers, booleanLayers, boundsOf, buildShape, createDocument, distributeLayers, ellipsePath,
  exportSvg, expandGroups, flattenSubpath, groupLayers, isSmooth, newPathLayer, newShapeFromDrag, parseDocument, parsePathData,
  parseSvg, pathToD, placeImportedLayers, rectPath, removeArtboard, removeNodes, serializeDocument, splitSegment, toggleSmooth,
  transformLayers, ungroupLayers, updateArtboard, regionArea, booleanRegions, rotationAbout, anchor, defaultGradient, defaultPattern, paintDef, patternShapes, gradientColorAt, gradientGeometry, paintFallbackColor, PATTERN_KINDS,
  type PathLayer, type StudioDocument,
} from "./index";

const rect = (x: number, y: number, w: number, h: number, extra: Partial<PathLayer> = {}) =>
  newPathLayer({ x, y, subpaths: rectPath(w, h), ...extra });
const docWith = (...ls: PathLayer[]): StudioDocument => ls.reduce((d, l) => addLayer(d, l), createDocument({ width: 400, height: 300 }));
const area = (l: PathLayer) => regionArea(booleanRegions("union", [{ subpaths: l.subpaths, x: l.x, y: l.y }]));

describe("trazados", () => {
  it("rectángulo, elipse y estrella tienen los límites esperados", () => {
    expect(boundsOf(rectPath(100, 50))).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    const e = boundsOf(ellipsePath(80, 40));
    expect(e.width).toBeCloseTo(80, 0); expect(e.height).toBeCloseTo(40, 0);
    expect(buildShape("star", 100, 100, { points: 5 })[0].nodes).toHaveLength(10);
    expect(buildShape("polygon", 100, 100, { sides: 7 })[0].nodes).toHaveLength(7);
  });

  it("rectángulo redondeado: 8 nodos y área menor que el cuadrado", () => {
    const sp = rectPath(100, 100, 20);
    expect(sp[0].nodes).toHaveLength(8);
    const a = regionArea(booleanRegions("union", [{ subpaths: sp, x: 0, y: 0 }]));
    expect(a).toBeLessThan(10000); expect(a).toBeGreaterThan(9500);
  });

  it("pathToD y parsePathData son inversos", () => {
    const sp = ellipsePath(100, 60);
    const back = parsePathData(pathToD(sp));
    expect(back).toHaveLength(1); expect(back[0].closed).toBe(true); expect(back[0].nodes).toHaveLength(4);
    expect(pathToD(back)).toBe(pathToD(sp));
  });

  it("parsePathData entiende relativos, H/V, curvas suaves y arcos", () => {
    const p = parsePathData("m10 10 h20 v20 l-20 0 z");
    expect(p[0].closed).toBe(true);
    expect(p[0].nodes.map((n) => [n.x, n.y])).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    const arc = parsePathData("M0 0 A50 50 0 0 1 100 0");
    const b = boundsOf(arc);
    expect(b.width).toBeCloseTo(100, 0); expect(b.height).toBeCloseTo(50, 0);
    const s = parsePathData("M0 0 C10 0 20 10 20 20 S30 40 40 40");
    expect(s[0].nodes).toHaveLength(3);
    expect(parsePathData("M1 2 L3 4 basura")[0].nodes).toHaveLength(2);
  });

  it("splitSegment conserva la forma y agrega un nodo", () => {
    const sp = ellipsePath(100, 100)[0];
    const sp2 = splitSegment(sp, 0, 0.5);
    expect(sp2.nodes).toHaveLength(5);
    const b1 = boundsOf([sp]), b2 = boundsOf([sp2]);
    expect(b2.width).toBeCloseTo(b1.width, 1); expect(b2.height).toBeCloseTo(b1.height, 1);
    const mid = flattenSubpath(sp2).some((p) => Math.hypot(p.x - sp2.nodes[1].x, p.y - sp2.nodes[1].y) < 0.01);
    expect(mid).toBe(true);
  });

  it("removeNodes y toggleSmooth", () => {
    const sp = rectPath(10, 10)[0];
    expect(removeNodes(sp, [0])!.nodes).toHaveLength(3);
    expect(removeNodes(sp, [0, 1, 2])).toBeNull();
    const smooth = toggleSmooth(sp, 1);
    expect(isSmooth(smooth.nodes[1])).toBe(true);
    expect(isSmooth(toggleSmooth(smooth, 1).nodes[1])).toBe(false);
  });
});

describe("booleanas", () => {
  const a = rect(0, 0, 100, 100, { name: "A" }), b = rect(50, 50, 100, 100, { name: "B" });
  const d = docWith(a, b);
  const ids = [a.id, b.id];
  it("unión", () => { const r = booleanLayers(d, ids, "union"); expect(area(r.layer!)).toBeCloseTo(17500, 0); expect(r.doc.layers).toHaveLength(1); });
  it("resta", () => { const r = booleanLayers(d, ids, "subtract"); expect(area(r.layer!)).toBeCloseTo(7500, 0); });
  it("intersección", () => { const r = booleanLayers(d, ids, "intersect"); expect(area(r.layer!)).toBeCloseTo(2500, 0); });
  it("exclusión", () => { const r = booleanLayers(d, ids, "exclude"); expect(area(r.layer!)).toBeCloseTo(15000, 0); });
  it("sin traslape la intersección queda vacía y se quitan las originales", () => {
    const far = rect(500, 500, 10, 10);
    const r = booleanLayers(docWith(a, far), [a.id, far.id], "intersect");
    expect(r.layer).toBeNull(); expect(r.doc.layers).toHaveLength(0);
  });
  it("el resultado hereda el estilo del sujeto y queda donde estaba la capa de arriba", () => {
    const s = rect(0, 0, 50, 50, { fill: "#ff0000" }), t = rect(10, 10, 50, 50, { fill: "#00ff00" });
    const other = rect(0, 0, 5, 5, { name: "otra" });
    const r = booleanLayers(docWith(s, t, other), [s.id, t.id], "union");
    expect(r.layer!.fill).toBe("#ff0000");
    expect(r.doc.layers.map((l) => l.id)).toEqual([r.layer!.id, other.id]);
  });
  it("necesita al menos dos trazados", () => { expect(booleanLayers(d, [a.id], "union").layer).toBeNull(); });
});

describe("grupos, alineación y transformaciones", () => {
  const a = rect(0, 0, 40, 40), b = rect(100, 20, 40, 40), c = rect(300, 60, 40, 40);
  const d = docWith(a, b, c);
  it("agrupa y desagrupa", () => {
    const g = groupLayers(d, [a.id, b.id]);
    expect(g.groupId).toBeTruthy();
    expect(expandGroups(g.doc, [a.id])).toEqual([a.id, b.id]);
    expect(ungroupLayers(g.doc, [a.id]).layers.every((l) => !l.groupId)).toBe(true);
    expect(groupLayers(d, [a.id]).groupId).toBeNull();
  });
  it("alinea a la izquierda, al centro y a una mesa", () => {
    const left = alignLayers(d, [a.id, b.id, c.id], "left");
    expect(left.layers.map((l) => l.x)).toEqual([0, 0, 0]);
    const cy = alignLayers(d, [a.id, b.id, c.id], "centerY");
    expect(new Set(cy.layers.map((l) => l.y + 20)).size).toBe(1);
    const toBoard = alignLayers(d, [a.id], "right", { x: 0, y: 0, width: 400, height: 300 });
    expect(toBoard.layers[0].x).toBe(360);
    expect(alignLayers(d, [a.id], "left")).toBe(d);
  });
  it("distribuye con espacios iguales", () => {
    const r = distributeLayers(d, [a.id, b.id, c.id], "horizontal");
    const [x0, x1, x2] = r.layers.map((l) => l.x);
    expect(x1 - (x0 + 40)).toBeCloseTo(x2 - (x1 + 40), 5);
  });
  it("rota 90° una forma y conserva el trazo", () => {
    const r = rect(0, 0, 100, 40, { stroke: "#000", strokeWidth: 4 });
    const out = transformLayers(docWith(r), [r.id], rotationAbout(90, 50, 20)).layers[0] as PathLayer;
    const bb = boundsOf(out.subpaths);
    expect(bb.width).toBeCloseTo(40, 3); expect(bb.height).toBeCloseTo(100, 3);
    expect(out.strokeWidth).toBeCloseTo(4, 5);
  });
});

describe("mesas de trabajo", () => {
  it("agrega, edita y elimina (siempre queda una)", () => {
    const d0 = createDocument({ width: 100, height: 100 });
    const { doc: d1, artboard } = addArtboard(d0, { x: 200, y: 0, width: 150.4, height: 100 });
    expect(d1.artboards).toHaveLength(2); expect(artboard.name).toBe("Mesa 2"); expect(artboard.width).toBe(150);
    const d2 = updateArtboard(d1, artboard.id, { name: "Tarjeta" });
    expect(d2.artboards[1].name).toBe("Tarjeta");
    const d3 = removeArtboard(removeArtboard(d2, artboard.id), d2.artboards[0].id);
    expect(d3.artboards).toHaveLength(1);
  });
});

describe("SVG", () => {
  it("exporta trazados con degradado, trazo y grupos", () => {
    const a = rect(10, 20, 100, 50, { fill: defaultGradient(), stroke: "#111", strokeWidth: 3, dash: [4, 2], cap: "round", join: "round" });
    const b = newShapeFromDrag("star", 0, 0, 60, 60);
    const g = groupLayers(docWith(a, b), [a.id, b.id]).doc;
    const svg = exportSvg(g);
    expect(svg).toMatch(/^<svg xmlns=/);
    expect(svg).toContain("<linearGradient"); expect(svg).toContain('stroke-dasharray="4 2"');
    expect(svg).toContain('stroke-linecap="round"'); expect(svg).toContain("<g id=\"group");
    expect(svg).toContain('transform="translate(10 20)"');
  });
  it("exporta una sola mesa con su viewBox", () => {
    const { doc, artboard } = addArtboard(createDocument({ width: 100, height: 100 }), { x: 300, y: 50, width: 200, height: 120 });
    expect(exportSvg(doc, { artboardId: artboard.id })).toContain('viewBox="300 50 200 120"');
  });
  it("importa path, rect, círculo, polígono, transform y degradado; ignora texto", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 100 50">
      <defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>
      <g transform="translate(10 5)" fill="#00ff00">
        <rect x="0" y="0" width="20" height="10" rx="2" fill="url(#g1)"/>
        <circle cx="40" cy="20" r="5" style="fill:rgb(255,0,0);stroke:#000;stroke-width:2"/>
      </g>
      <polygon points="0,0 10,0 5,8" fill="none" stroke="blue"/>
      <path d="M0 0 L10 0 L10 10 Z" fill="#abc" opacity="0.5"/>
      <text x="1" y="2">hola</text>
    </svg>`;
    const r = parseSvg(svg);
    expect(r.width).toBe(200); expect(r.layers).toHaveLength(4); expect(r.skipped).toEqual(["text"]);
    const [rc, ci, pg, pa] = r.layers;
    expect(typeof rc.fill).toBe("object"); expect((rc.fill as any).stops).toHaveLength(2);
    expect(rc.x).toBeCloseTo(20, 5); // (10 + 0) * escala 2
    expect(ci.fill).toBe("#ff0000"); expect(ci.stroke).toBe("#000000"); expect(ci.strokeWidth).toBeCloseTo(4, 5);
    expect(pg.fill).toBeNull(); expect(pg.stroke).toBe("#0000ff");
    expect(pa.fill).toBe("#aabbcc"); expect(pa.opacity).toBe(0.5);
    expect(rc.groupId && rc.groupId === ci.groupId).toBeTruthy();
  });
  it("exportar y volver a importar conserva las formas", () => {
    const d = docWith(rect(10, 10, 80, 40, { fill: "#ff8800" }), newShapeFromDrag("ellipse", 100, 100, 160, 140));
    const back = parseSvg(exportSvg({ ...d, background: null }));
    expect(back.layers).toHaveLength(2);
    expect(back.layers[0].fill).toBe("#ff8800");
    const b = boundsOf(back.layers[0].subpaths);
    expect([back.layers[0].x, b.width, b.height]).toEqual([10, 80, 40]);
  });
  it("rechaza archivos que no son SVG y coloca lo importado dentro de la mesa", () => {
    expect(() => parseSvg("hola")).toThrow();
    const imp = parseSvg(`<svg width="1000" height="500"><rect width="1000" height="500"/></svg>`);
    const placed = placeImportedLayers(createDocument({ width: 200, height: 200 }), imp);
    const l = placed.layers[0] as PathLayer;
    expect(boundsOf(l.subpaths).width + 0).toBeCloseTo(200, 3);
    expect(l.y).toBeCloseTo(50, 3);
  });
});

describe("guardado", () => {
  it("las capas vectoriales sobreviven a guardar y abrir", () => {
    const l = rect(5, 6, 30, 30, { fill: defaultGradient(), dash: [3, 3], groupId: "g1" });
    const doc = docWith(l, newPathLayer({ subpaths: [{ closed: false, nodes: [anchor(0, 0), anchor(10, 10, -3, 0, 3, 0)] }], fill: null, stroke: "#000", strokeWidth: 2 }));
    const back = parseDocument(serializeDocument(doc));
    expect(back.layers).toEqual(doc.layers);
  });
});

describe("motivos y degradado cónico (ADR 0043)", () => {
  it("exporta un motivo como <pattern> y un cónico como cuñas", () => {
    const a = rect(0, 0, 100, 100, { fill: defaultPattern("stripes", "#112233") });
    const svg = exportSvg(docWith(a));
    expect(svg).toContain("<pattern"); expect(svg).toContain("#112233"); expect(svg).toContain("<rect");
    const c = rect(0, 0, 100, 100, { fill: { ...defaultGradient(), type: "conic" } });
    const sc = exportSvg(docWith(c));
    expect(sc).toContain("<pattern"); expect((sc.match(/<path d="M/g) ?? []).length).toBeGreaterThan(50);
  });
  it("cada motivo tiene piezas y el SVG de color liso no cambia", () => {
    for (const k of PATTERN_KINDS) expect(patternShapes(k, 24).length).toBeGreaterThan(0);
    expect(paintDef("#ff0000", { x: 0, y: 0, width: 10, height: 10 }, "x")).toBeNull();
    expect(paintFallbackColor(defaultPattern("dots", "#abcdef"))).toBe("#abcdef");
  });
  it("el cónico usa el ángulo como inicio y interpola colores", () => {
    const g = { ...defaultGradient("#000000"), type: "conic" as const, angle: 90, stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#ffffff" }] };
    const geo = gradientGeometry(g, { x: 0, y: 0, width: 100, height: 50 }) as any;
    expect(geo.cx).toBe(50); expect(geo.cy).toBe(25); expect(geo.start).toBeCloseTo(Math.PI / 2);
    expect(gradientColorAt(g, 0.5)).toBe("#808080");
  });
  it("el motivo sobrevive guardar y abrir", () => {
    const l = rect(0, 0, 50, 50, { fill: defaultPattern("zigzag", "#334455") });
    const back = parseDocument(serializeDocument(docWith(l)));
    expect((back.layers[0] as PathLayer).fill).toMatchObject({ type: "pattern", kind: "zigzag", fg: "#334455" });
  });
});
