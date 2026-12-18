import { describe, expect, it } from "vitest";
import {
  DEFAULT_BRAND, GALLERY_TEMPLATES, ICON_TEMPLATES, SOCIAL_FORMATS, TEMPLATES, addBrandColor, addBrandLogo, addCarouselSlide, addTemplateArtboard, approxBox, brandOf, brandRoles,
  buildIco, buildIcns, buildSvgSprite, buildTemplate, contentOf, contrastRatio, createCarousel, createDocument, createIconProject, estimateTextWidth, exportSvg, fitText,
  formatById, iconFiles, iconSizesFor, iosContentsJson, layersInArtboard, moveCarouselSlide, newAsset, openProject, planBatchExport, pngSize, pruneAssets, removeBrandColor,
  removeCarouselSlide, resizeToFormats, safeRect, setBrandPalette, textLayersIn, textOn, updateBrandColor, writeProjectPackage, wrapText, normalizeBrand, normalizeContent,
  type StudioDocument,
} from "./index";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const fakePng = (n: number) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); new DataView(b.buffer).setUint32(16, n); new DataView(b.buffer).setUint32(20, n); return b; };

describe("kit de marca", () => {
  it("siempre entrega un color por rol y reemplaza al repetir un rol", () => {
    const d = createDocument();
    expect(brandOf(d)).toBe(DEFAULT_BRAND);
    const r = brandRoles(DEFAULT_BRAND); expect(Object.keys(r).sort()).toEqual(["accent", "dark", "light", "primary", "secondary"]);
    const id = DEFAULT_BRAND.colors[1].id;
    const d2 = updateBrandColor(d, id, { role: "primary", value: "#112233" });
    expect(brandRoles(brandOf(d2)).primary).toBe("#112233");
    expect(brandOf(d2).colors.filter((c) => c.role === "primary")).toHaveLength(1);
  });
  it("rechaza colores inválidos y limita la cantidad", () => {
    let d = createDocument();
    expect(addBrandColor(d, "rojo")).toBe(d);
    for (let i = 0; i < 40; i++) d = addBrandColor(d, "#abcdef");
    expect(brandOf(d).colors.length).toBe(24);
    expect(brandOf(removeBrandColor(d, brandOf(d).colors[0].id)).colors.length).toBe(23);
  });
  it("setBrandPalette asigna roles a los primeros cinco", () => {
    const d = setBrandPalette(createDocument(), ["#111111", "#222222", "#333333", "#444444", "#555555", "#666666", "malo"]);
    expect(brandOf(d).colors).toHaveLength(6);
    expect(brandRoles(brandOf(d)).accent).toBe("#333333");
  });
  it("textOn elige texto legible", () => {
    for (const bg of ["#ffffff", "#000000", "#6d5efc", "#f5b942", "#17151f"]) expect(contrastRatio(bg, textOn(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it("los logos viajan como assets y sobreviven a guardar y abrir", async () => {
    let d = createDocument({ name: "Marca" });
    const a = newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1);
    d = addBrandLogo(d, a, "Logo");
    d = setBrandPalette(d, ["#ff0000", "#00ff00", "#0000ff"]);
    expect(Object.keys(pruneAssets(d).assets)).toContain(a.id); // aunque ninguna capa lo use
    const { bytes } = await writeProjectPackage(d);
    const back = (await openProject(bytes)).doc;
    expect(brandOf(back).logos[0]).toMatchObject({ name: "Logo", assetId: a.id });
    expect(back.assets[a.id]).toBeTruthy();
    expect(brandRoles(brandOf(back)).primary).toBe("#ff0000");
  });
  it("normalizeBrand descarta logos sin asset, fuentes con código y colores rotos", () => {
    const k = normalizeBrand({ name: "X", colors: [{ id: "a", value: "#abc" }, { id: "b", value: "#aabbcc", role: "primary" }, { id: "c", value: "#aabbdd", role: "primary" }],
      logos: [{ id: "l", assetId: "nada" }], fonts: { heading: "x;}</style>", body: "Georgia, serif" } }, {})!;
    expect(k.colors).toHaveLength(2); expect(k.colors.filter((c) => c.role === "primary")).toHaveLength(1);
    expect(k.logos).toHaveLength(0); expect(k.fonts.heading).toBe(DEFAULT_BRAND.fonts.heading); expect(k.fonts.body).toBe("Georgia, serif");
    expect(normalizeBrand(null, {})).toBeUndefined();
  });
});

describe("texto", () => {
  it("estima y parte renglones", () => {
    expect(estimateTextWidth("iii", 100)).toBeLessThan(estimateTextWidth("MMM", 100));
    const w = wrapText("una frase bastante larga para romper", 40, 400);
    expect(w.split("\n").length).toBeGreaterThan(1);
    for (const l of w.split("\n")) expect(estimateTextWidth(l, 40)).toBeLessThanOrEqual(420);
  });
  it("fitText reduce el tamaño hasta caber", () => {
    const r = fitText("Un titular largo que no cabe en una sola línea", { width: 500, height: 200 }, 200, 20);
    expect(r.size).toBeLessThan(200); expect(r.text.split("\n").length * r.size * 1.2).toBeLessThanOrEqual(200);
  });
});

describe("formatos y plantillas", () => {
  it("los ids son únicos y las zonas seguras caben en el lienzo", () => {
    expect(new Set(SOCIAL_FORMATS.map((f) => f.id)).size).toBe(SOCIAL_FORMATS.length);
    for (const f of SOCIAL_FORMATS) { const s = safeRect(f); expect(s.width).toBeGreaterThan(0); expect(s.height).toBeGreaterThan(0); expect(s.x + s.width).toBeLessThanOrEqual(f.width); }
  });
  it("toda plantilla se dibuja en todo formato con valores finitos y texto dentro de la mesa", () => {
    for (const f of SOCIAL_FORMATS) for (const t of TEMPLATES) {
      const layers = buildTemplate(t.id, f.width, f.height, { safe: safeRect(f) });
      expect(layers.length).toBeGreaterThan(1);
      for (const l of layers) {
        const b = approxBox(l);
        for (const n of [b.x, b.y, b.width, b.height]) expect(Number.isFinite(n), `${t.id}/${f.id}/${l.name}`).toBe(true);
        if (l.kind === "text") {
          expect(l.fontSize, `${t.id}/${f.id}/${l.name}`).toBeGreaterThan(5);
          expect(b.x + b.width, `${t.id}/${f.id}/${l.name} ancho`).toBeLessThanOrEqual(f.width * 1.03);
          expect(b.y + b.height, `${t.id}/${f.id}/${l.name} alto`).toBeLessThanOrEqual(f.height * 1.03);
          expect(b.x, `${t.id}/${f.id}/${l.name} x`).toBeGreaterThanOrEqual(-f.width * 0.03);
        }
      }
    }
  });
  it("usa los colores y fuentes del kit y los textos pasados", () => {
    let d = setBrandPalette(createDocument(), ["#ff0000", "#00ff00", "#0000ff", "#ffffff", "#000000"]);
    d = { ...d, brand: { ...brandOf(d), fonts: { heading: "Georgia, serif", body: "Verdana, sans-serif" } } };
    const layers = buildTemplate("oferta", 1080, 1080, { kit: brandOf(d), texts: { title: "-50%" } });
    expect(layers.some((l) => l.kind === "shape" && l.fill === "#ff0000")).toBe(true);
    const t = layers.find((l) => l.kind === "text" && l.text === "-50%");
    expect(t && t.kind === "text" && t.fontFamily).toBe("Georgia, serif");
  });
  it("la galería no incluye las plantillas de carrusel y desconocidas fallan", () => {
    expect(GALLERY_TEMPLATES.every((t) => t.category !== "carrusel")).toBe(true);
    expect(() => buildTemplate("nope", 10, 10)).toThrow();
  });
});

describe("mesas de redes", () => {
  it("el primer proyecto vacío reutiliza su mesa; el resto se coloca a la derecha", () => {
    const d0 = createDocument({ width: 500, height: 500 });
    const r = addTemplateArtboard(d0, { formatId: "ig-story", templateId: "anuncio" });
    expect(r.doc.artboards).toHaveLength(1); expect(r.doc.width).toBe(1080); expect(r.doc.height).toBe(1920);
    const r2 = addTemplateArtboard(r.doc, { formatId: "yt-thumb", templateId: "portada" });
    expect(r2.doc.artboards).toHaveLength(2);
    expect(r2.artboard.x).toBeGreaterThanOrEqual(1080 + 100);
    const mine = layersInArtboard(r2.doc, r2.artboard).length; expect(mine).toBe(r2.layers.length);
    expect(layersInArtboard(r2.doc, r2.doc.artboards[0]).length).toBe(r.layers.length);
  });
  it("textLayersIn lista los textos editables de una mesa", () => {
    const r = addTemplateArtboard(createDocument(), { formatId: "ig-post", templateId: "consejo" });
    const names = textLayersIn(r.doc, r.artboard.id).map((l) => l.name);
    expect(names).toContain("Título"); expect(names.length).toBeGreaterThanOrEqual(4);
  });
});

describe("redimensionar a varios formatos", () => {
  const base = () => addTemplateArtboard(createDocument(), { formatId: "ig-post", templateId: "oferta" });
  it("crea una mesa por formato, sin repetir el tamaño de origen, y no toca el original", () => {
    const r = base(); const before = JSON.stringify(layersInArtboard(r.doc, r.artboard));
    const out = resizeToFormats(r.doc, r.artboard.id, ["ig-story", "yt-thumb", "ig-post", "x-post"]);
    expect(out.created.map((a) => `${a.width}x${a.height}`)).toEqual(["1080x1920", "1280x720", "1600x900"]);
    expect(JSON.stringify(layersInArtboard(out.doc, out.doc.artboards[0]))).toBe(before);
    for (const ab of out.created) {
      const ls = layersInArtboard(out.doc, ab);
      expect(ls.length).toBe(r.layers.length);
      const bg = ls.find((l) => l.name === "Fondo")!;
      expect(bg.kind === "shape" && [bg.x, bg.y, bg.width, bg.height]).toEqual([ab.x, ab.y, ab.width, ab.height]); // el fondo cubre la mesa
      for (const l of ls) if (l.kind === "text") { const b = approxBox(l); expect(b.x + b.width).toBeLessThanOrEqual(ab.x + ab.width * 1.05); expect(b.x).toBeGreaterThanOrEqual(ab.x - ab.width * 0.05); }
    }
  });
  it("lo que estaba dentro de la zona segura sigue dentro en cada formato de destino", () => {
    const r = addTemplateArtboard(createDocument(), { formatId: "ig-post", templateId: "consejo" });
    const out = resizeToFormats(r.doc, r.artboard.id, SOCIAL_FORMATS.map((f) => f.id));
    expect(out.created.length).toBeGreaterThan(10);
    for (const ab of out.created) {
      const f = SOCIAL_FORMATS.find((x) => x.width === ab.width && x.height === ab.height)!; const sr = safeRect(f);
      for (const l of layersInArtboard(out.doc, ab)) {
        if (l.kind !== "text") continue;
        const b = approxBox(l); const tol = ab.width * 0.02;
        expect(b.x - ab.x, `${f.id}/${l.name}`).toBeGreaterThanOrEqual(sr.x - tol); expect(b.x + b.width - ab.x, `${f.id}/${l.name}`).toBeLessThanOrEqual(sr.x + sr.width + tol);
        expect(b.y - ab.y, `${f.id}/${l.name}`).toBeGreaterThanOrEqual(sr.y - tol); expect(b.y + b.height - ab.y, `${f.id}/${l.name}`).toBeLessThanOrEqual(sr.y + sr.height + tol);
      }
    }
  });
  it("no deja ids repetidos", () => {
    const r = base(); const out = resizeToFormats(r.doc, r.artboard.id, ["ig-story", "x-post"]);
    expect(new Set(out.doc.layers.map((l) => l.id)).size).toBe(out.doc.layers.length);
  });
  it("conserva la proporción: el texto crece con el factor menor", () => {
    const r = base(); const out = resizeToFormats(r.doc, r.artboard.id, ["ig-story"]);
    const src = r.layers.find((l) => l.kind === "text" && l.name === "Cifra")!; const dst = layersInArtboard(out.doc, out.created[0]).find((l) => l.kind === "text" && l.name === "Cifra")!;
    expect(src.kind === "text" && dst.kind === "text" && dst.fontSize / src.fontSize).toBeCloseTo(1, 1); // zonas seguras casi igual de anchas
  });
  it("origen desconocido no cambia nada", () => { const d = createDocument(); expect(resizeToFormats(d, "x", ["ig-story"]).doc).toBe(d); });
});

describe("carruseles", () => {
  it("crea n diapositivas contiguas con indicador n/N", () => {
    const { doc, carousel } = createCarousel(createDocument(), { slides: 5, name: "Guía" });
    expect(carousel.slideIds).toHaveLength(5); expect(doc.artboards).toHaveLength(5);
    expect(doc.artboards.every((a) => a.width === 1080 && a.height === 1350)).toBe(true);
    const xs = doc.artboards.map((a) => a.x); expect(xs).toEqual([...xs].sort((a, b) => a - b));
    const ind = textLayersIn(doc, carousel.slideIds[2]).find((l) => l.name === "Indicador")!; expect(ind.text).toBe("3/5");
    expect(contentOf(doc).carousels).toHaveLength(1);
  });
  it("agregar, mover y quitar renumera", () => {
    const created = createCarousel(createDocument(), { slides: 3 });
    const carousel = created.carousel;
    let doc = created.doc;
    doc = addCarouselSlide(doc, carousel.id, carousel.slideIds[0]);
    let car = contentOf(doc).carousels[0]; expect(car.slideIds).toHaveLength(4);
    const label = (d: StudioDocument, i: number) => textLayersIn(d, contentOf(d).carousels[0].slideIds[i]).find((l) => l.name === "Indicador")!.text;
    expect(label(doc, 3)).toBe("4/4");
    const first = car.slideIds[0];
    doc = moveCarouselSlide(doc, carousel.id, 0, 3); car = contentOf(doc).carousels[0]; expect(car.slideIds[3]).toBe(first); expect(label(doc, 3)).toBe("4/4");
    doc = removeCarouselSlide(doc, carousel.id, first); car = contentOf(doc).carousels[0];
    expect(car.slideIds).toHaveLength(3); expect(doc.artboards).toHaveLength(3); expect(label(doc, 2)).toBe("3/3");
    expect(new Set(doc.layers.map((l) => l.id)).size).toBe(doc.layers.length);
  });
  it("sobrevive a guardar y abrir; las referencias rotas se descartan", async () => {
    const { doc, carousel } = createCarousel(createDocument(), { slides: 3 });
    const back = (await openProject((await writeProjectPackage(doc)).bytes)).doc;
    expect(contentOf(back).carousels[0].slideIds).toEqual(carousel.slideIds);
    const n = normalizeContent({ carousels: [{ id: "c", slideIds: ["zzz", doc.artboards[0].id] }, { id: "d", slideIds: ["zzz"] }], icons: [{ artboardId: "zzz" }] }, doc)!;
    expect(n.carousels).toHaveLength(1); expect(n.carousels[0].slideIds).toEqual([doc.artboards[0].id]); expect(n.icons).toHaveLength(0);
  });
});

describe("exportación por lotes", () => {
  it("nombres únicos por plataforma, tamaño y escala", () => {
    let d = createDocument(); d = addTemplateArtboard(d, { formatId: "ig-post", templateId: "oferta", name: "Verano" }).doc;
    d = addTemplateArtboard(d, { formatId: "ig-post", templateId: "oferta", name: "Verano" }).doc;
    d = addTemplateArtboard(d, { formatId: "yt-thumb", templateId: "portada", name: "Ñandú ¡Hola!" }).doc;
    const ids = d.artboards.map((a) => a.id);
    const plan = planBatchExport(d, ids, { scale: 2, ext: "jpg" });
    expect(plan.map((p) => p.path)).toEqual(["instagram/verano-2160x2700@2x.jpg", "instagram/verano-2160x2700@2x-2.jpg", "youtube/nandu-hola-2560x1440@2x.jpg"]);
    expect(plan[0]).toMatchObject({ width: 2160, height: 2700 });
    expect(new Set(plan.map((p) => p.path)).size).toBe(3);
  });
});

describe("íconos", () => {
  it("cada plantilla tiene guías dentro del lienzo y tamaños de vista ordenados", () => {
    for (const t of ICON_TEMPLATES) {
      expect(t.guides.length).toBeGreaterThan(2);
      for (const g of t.guides) {
        if (g.type === "rect") { expect(g.x).toBeGreaterThanOrEqual(0); expect(g.x + g.width).toBeLessThanOrEqual(1.0001); }
        if (g.type === "circle") expect(g.d).toBeLessThanOrEqual(1);
      }
      expect(t.previewSizes[0]).toBeLessThanOrEqual(t.size);
    }
  });
  it("crea una mesa cuadrada con ícono de partida y la registra", () => {
    const r = createIconProject(createDocument({ width: 300, height: 300 }), "app-ios");
    expect(r.artboard).toMatchObject({ width: 1024, height: 1024 }); expect(r.doc.artboards).toHaveLength(1);
    expect(contentOf(r.doc).icons[0]).toMatchObject({ artboardId: r.artboard.id, template: "app-ios" });
    const r2 = createIconProject(r.doc, "favicon"); expect(r2.doc.artboards).toHaveLength(2); expect(r2.artboard.x).toBeGreaterThan(1024);
    expect(() => createIconProject(r.doc, "x")).toThrow();
  });
  it("iOS: 1024 sin transparencia, sin duplicados y con Contents.json coherente", () => {
    const files = iconFiles("ios"); expect(files.every((f) => f.opaque)).toBe(true);
    expect(files.some((f) => f.size === 1024)).toBe(true);
    const json = JSON.parse(iosContentsJson());
    for (const e of json.images) expect(files.map((f) => f.path.split("/").pop())).toContain(e.filename);
    expect(new Set(files.map((f) => f.path)).size).toBe(files.length);
  });
  it("todas las plataformas generan rutas únicas y tamaños razonables", () => {
    for (const p of ["ios", "macos", "windows", "android", "web"] as const) {
      const f = iconFiles(p); expect(new Set(f.map((x) => x.path)).size).toBe(f.length);
      for (const x of f) { expect(x.size).toBeGreaterThanOrEqual(16); expect(x.size).toBeLessThanOrEqual(1024); }
    }
    expect(iconSizesFor(["windows", "web"])).toEqual([...new Set([...iconSizesFor(["windows"]), ...iconSizesFor(["web"])])].sort((a, b) => a - b));
    expect(iconFiles("android").find((f) => f.adaptive && f.path.includes("xxxhdpi"))!.size).toBe(432);
  });
  it(".ico: cabecera, directorio y 256 como 0", () => {
    const ico = buildIco([{ size: 32, png: fakePng(32) }, { size: 256, png: fakePng(256) }, { size: 16, png: fakePng(16) }]);
    const dv = new DataView(ico.buffer);
    expect([dv.getUint16(0, true), dv.getUint16(2, true), dv.getUint16(4, true)]).toEqual([0, 1, 3]);
    expect([ico[6], ico[22], ico[38]]).toEqual([16, 32, 0]);
    const off = dv.getUint32(6 + 12, true), len = dv.getUint32(6 + 8, true);
    expect(pngSize(ico.subarray(off, off + len))).toEqual({ width: 16, height: 16 });
    expect(() => buildIco([])).toThrow(); expect(() => buildIco([{ size: 512, png: fakePng(512) }])).toThrow();
  });
  it(".icns: firma, longitud total y trozos con PNG", () => {
    const icns = buildIcns([16, 32, 128, 256, 512, 1024].map((s) => ({ size: s, png: fakePng(s) })));
    expect(new TextDecoder().decode(icns.subarray(0, 4))).toBe("icns");
    const dv = new DataView(icns.buffer); expect(dv.getUint32(4)).toBe(icns.length);
    const types: string[] = []; let o = 8;
    while (o < icns.length) { types.push(new TextDecoder().decode(icns.subarray(o, o + 4))); const len = dv.getUint32(o + 4); expect(pngSize(icns.subarray(o + 8, o + len))).not.toBeNull(); o += len; }
    expect(o).toBe(icns.length); expect(types).toEqual(expect.arrayContaining(["icp4", "icp5", "ic07", "ic08", "ic09", "ic10", "ic11", "ic13", "ic14"]));
    expect(() => buildIcns([{ size: 20, png: fakePng(20) }])).toThrow();
  });
  it("hoja SVG: un símbolo por ícono, ids únicos y degradados aislados", () => {
    const d = createIconProject(createDocument(), "ui-glyph", "Buscar").doc;
    const svg = exportSvg(d, { artboardId: d.artboards[0].id });
    const sprite = buildSvgSprite([{ name: "Buscar", svg }, { name: "Buscar", svg: svg.replace("<defs>", "<defs>") }, { name: "x", svg: "no es svg" }]);
    expect((sprite.match(/<symbol /g) ?? []).length).toBe(2);
    expect(sprite).toContain('id="buscar"'); expect(sprite).toContain('id="buscar-2"'); expect(sprite).toContain('viewBox="0 0 480 480"');
    const grad = buildSvgSprite([{ name: "g", svg: `<svg viewBox="0 0 1 1"><defs><linearGradient id="g1"/></defs><rect fill="url(#g1)"/></svg>` }]);
    expect(grad).toContain('id="g__g1"'); expect(grad).toContain("url(#g__g1)");
  });
  it("las plantillas de ícono usan el kit (fondo con el color principal)", () => {
    const d = setBrandPalette(createDocument(), ["#123456", "#222222", "#333333", "#eeeeee", "#000000"]);
    const r = createIconProject(d, "app-ios");
    expect(r.doc.layers.find((l) => l.name === "Fondo")).toMatchObject({ fill: "#123456" });
    expect(formatById("ig-post")).toBeTruthy();
  });
});
