import { describe, expect, it } from "vitest";
import {
  FILE_VERSION, NTSC_23976, NTSC_2997, NTSC_5994, buildProject, createDocument, fpsLabel, fpsRational, formatTimecode, frameCountFor, frameTime, marginGuides,
  openProject, pxToUnit, PRESET_GROUPS, formatById, deviceById, setJpegDensity, setPngDensity, unitToPx, writeProjectPackage, serializeDocument, parseDocument, encodeApng, type ProjectSpec,
} from "./index";

const spec = (p: Partial<ProjectSpec>): ProjectSpec => ({
  workspace: "foto", name: "P", width: 1000, height: 800, unit: "px", dpi: 72, keepDpi: false, background: "#ffffff", cmyk: false, bleedMm: 0, marginPx: 0,
  fps: 30, duration: 5, sampleRate: 48000, channels: 2, artboards: 1,
  ui: { deviceId: "desktop", screens: 1, columns: 0, gutter: 20, margin: 24 },
  content: { kind: "post", formatId: "ig-post", slides: 5, iconTemplate: "app-ios", pages: 4 },
  brand: { base: "#6d5efc", harmony: "analogous", heading: "Georgia, serif", body: "Verdana, sans-serif" }, ...p,
});

describe("fps de televisión", () => {
  it("son fracciones exactas n×1000/1001", () => {
    expect(fpsRational(23.976)).toEqual({ num: 24000, den: 1001 });
    expect(fpsRational(NTSC_2997)).toEqual({ num: 30000, den: 1001 });
    expect(fpsRational(59.94)).toEqual({ num: 60000, den: 1001 });
    expect(fpsRational(25)).toEqual({ num: 25, den: 1 });
    expect([NTSC_23976, NTSC_2997, NTSC_5994].map(fpsLabel)).toEqual(["23,976", "29,97", "59,94"]);
  });

  it("no acumulan desfase en un clip de 2 horas", () => {
    for (const fps of [NTSC_23976, NTSC_2997, NTSC_5994]) {
      const { num, den } = fpsRational(fps);
      const n = frameCountFor(7200, fps);
      // el último fotograma termina a menos de medio fotograma del final del audio
      expect(Math.abs(frameTime(n, fps) - 7200)).toBeLessThanOrEqual(den / num / 2 + 1e-9);
      // cada instante es exactamente i·1001/num, sin suma acumulada
      for (const i of [1, 1000, n - 1]) expect(Math.round(frameTime(i, fps) * num)).toBe(i * 1001);
    }
  });

  it("código de tiempo con drop frame en 29,97 y 59,94", () => {
    const at = (frame: number, fps: number) => formatTimecode(frameTime(frame, fps), fps);
    expect(at(1799, NTSC_2997)).toBe("00:59;29");
    expect(at(1800, NTSC_2997)).toBe("01:00;02");
    expect(at(17982, NTSC_2997)).toBe("10:00;00");
    expect(at(3600, NTSC_5994)).toBe("01:00;04");
    // el reloj coincide tras una hora
    expect(formatTimecode(3600, NTSC_2997)).toBe("01:00:00;00");
    expect(formatTimecode(1, NTSC_23976)).toBe("00:01:00");
    expect(formatTimecode(61.5, 30)).toBe("01:01:15");
  });

  it("se guardan y se abren sin redondearse", async () => {
    const d = buildProject(spec({ workspace: "motion", fps: NTSC_2997, duration: 12 }));
    expect(d.timeline.fps).toBe(NTSC_2997);
    const back = (await openProject((await writeProjectPackage(d)).bytes)).doc;
    expect(back.timeline.fps).toBe(NTSC_2997);
    expect(back.timeline.comps[0]).toMatchObject({ fps: NTSC_2997, duration: 12 });
  });

  it("el PNG animado escribe la fracción exacta", () => {
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0]);
    const out = encodeApng([png], NTSC_2997);
    const i = out.findIndex((_, k) => out[k] === 102 && out[k + 1] === 99 && out[k + 2] === 84 && out[k + 3] === 76); // fcTL
    const dv = new DataView(out.buffer, i + 4);
    expect([dv.getUint16(20), dv.getUint16(22)]).toEqual([1001, 30000]);
  });
});

describe("unidades y resolución", () => {
  it("convierte en los dos sentidos", () => {
    expect(Math.round(unitToPx(210, "mm", 300))).toBe(2480);
    expect(pxToUnit(2480, "mm", 300)).toBeCloseTo(210, 0);
    expect(unitToPx(1, "in", 72)).toBe(72);
    expect(unitToPx(72, "pt", 300)).toBe(300);
  });
  it("escribe los ppp dentro de PNG y JPG", () => {
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...new Array(17).fill(0), 0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0]);
    const out = setPngDensity(setPngDensity(png, 72), 300);
    expect(out.length).toBe(png.length + 21);
    expect(new DataView(out.buffer).getUint32(41)).toBe(11811);
    const jpg = setJpegDensity(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), 300);
    expect([...jpg.slice(13, 18)]).toEqual([1, 1, 44, 1, 44]);
    expect([...setJpegDensity(jpg, 96).slice(13, 18)]).toEqual([1, 0, 96, 0, 96]);
  });
});

describe("crear proyecto", () => {
  it("foto de imprenta: CMYK, sangrado, márgenes como guías y ppp", () => {
    const d = buildProject(spec({ cmyk: true, bleedMm: 3, marginPx: 50, unit: "mm", dpi: 300, keepDpi: true }));
    expect(d.colorMode).toBe("cmyk");
    expect(d.setup).toEqual({ unit: "mm", dpi: 300, bleedMm: 3 });
    expect(d.guides!.map((g) => `${g.axis}${g.pos}`).sort()).toEqual(["x50", "x950", "y50", "y750"]);
  });
  it("vector: mesas en fila con sus márgenes", () => {
    const d = buildProject(spec({ workspace: "vector", artboards: 3, marginPx: 10 }));
    expect(d.artboards.map((a) => a.x)).toEqual([0, 1080, 2160]);
    expect(d.guides!.filter((g) => g.axis === "x")).toHaveLength(6);
  });
  it("video: fps y audio; no guarda nada de imprenta", () => {
    const d = buildProject(spec({ workspace: "video", fps: 25, sampleRate: 44100, channels: 1, cmyk: true, bleedMm: 3, marginPx: 20 }));
    expect(d.timeline.fps).toBe(25);
    expect(d.setup).toEqual({ audio: { sampleRate: 44100, channels: 1 } });
    expect(d.colorMode).toBeUndefined();
    expect(d.guides).toBeUndefined();
  });
  it("UI: pantallas del dispositivo con su retícula", () => {
    const d = buildProject(spec({ workspace: "ui", width: 402, height: 874, ui: { deviceId: "iphone-18-pro", screens: 3, columns: 4, gutter: 16, margin: 20 } }));
    const frames = d.ui!.pages[0].roots.map((id) => d.ui!.nodes[id]);
    expect(frames).toHaveLength(3);
    expect(frames[0]).toMatchObject({ w: 402, h: 874, device: "iphone-18-pro", grids: [expect.objectContaining({ count: 4, gutter: 16, margin: 20 })] });
    expect(new Set(frames.map((f) => f.x)).size).toBe(3);
  });
  it("contenido: publicación, carrusel, ícono y documento", () => {
    const post = buildProject(spec({ workspace: "contenido", width: 1080, height: 1350 }));
    expect(post.artboards).toHaveLength(1);
    const car = buildProject(spec({ workspace: "contenido", content: { ...spec({}).content, kind: "carousel", formatId: "ig-carousel", slides: 4 } }));
    expect(car.artboards).toHaveLength(4);
    expect(car.content!.carousels[0].slideIds).toHaveLength(4);
    const icon = buildProject(spec({ workspace: "contenido", width: 1024, height: 1024, content: { ...spec({}).content, kind: "icon", iconTemplate: "app-ios" } }));
    expect(icon.content!.icons).toHaveLength(1);
    expect(icon.width).toBe(1024);
    const doc = buildProject(spec({ workspace: "contenido", width: 794, height: 1123, content: { ...spec({}).content, kind: "document", pages: 5 } }));
    expect(doc.artboards).toHaveLength(5);
  });
  it("marca: el color elegido queda como principal, con las tipografías", () => {
    const d = buildProject(spec({ workspace: "marca", name: "Acme" }));
    expect(d.brand).toMatchObject({ name: "Acme", fonts: { heading: "Georgia, serif", body: "Verdana, sans-serif" } });
    expect(d.brand!.colors[0]).toMatchObject({ value: "#6d5efc", role: "primary" });
    expect(d.brand!.colors).toHaveLength(5);
  });
  it("márgenes que no caben no crean guías", () => {
    expect(marginGuides(createDocument({ width: 100, height: 100 }), 60).guides).toBeUndefined();
  });
});

describe("proyectos anteriores", () => {
  it("un documento sin ajustes se abre igual y no gana ninguno", async () => {
    const old = createDocument({ name: "Antiguo", width: 640, height: 480 });
    const back = (await openProject((await writeProjectPackage(old)).bytes)).doc;
    expect(back.setup).toBeUndefined();
    expect(back.timeline.fps).toBe(30);
    const legacy = parseDocument(serializeDocument(old));
    expect(legacy.setup).toBeUndefined();
    expect(FILE_VERSION).toBeGreaterThanOrEqual(36);
  });
});

describe("medidas y Contenido personalizado", () => {
  it("cada medida de redes y dispositivos coincide en todos los modos", () => {
    const by = (id: string) => PRESET_GROUPS.flatMap((g) => g.presets).find((p) => p.id === id)!;
    for (const [preset, format] of [["ig-post", "ig-post"], ["ig-square", "ig-square"], ["story", "ig-story"], ["yt-thumb", "yt-thumb"], ["fb-cover", "fb-cover"], ["linkedin", "li-post"], ["x-post", "x-post"], ["og", "fb-post"]])
      expect([by(preset).width, by(preset).height]).toEqual([formatById(format)!.width, formatById(format)!.height]);
    for (const [preset, device] of [["web-desktop", "desktop"], ["web-hd", "desktop-hd"], ["web-tablet", "ipad-pro-11"], ["iphone", "iphone-18-pro"], ["android", "android-compact"], ["ipad", "ipad"]])
      expect([by(preset).width, by(preset).height]).toEqual([deviceById(device)!.w, deviceById(device)!.h]);
  });

  const contenido = (content: object, width: number, height: number) => {
    const base = spec({ workspace: "contenido", width, height });
    return buildProject({ ...base, content: { ...base.content, ...content } });
  };

  it("publicación, carrusel e ícono respetan el tamaño elegido", () => {
    expect(contenido({ kind: "post" }, 900, 700).artboards[0]).toMatchObject({ width: 900, height: 700, name: "Publicación" });
    const car = contenido({ kind: "carousel", formatId: "ig-carousel", slides: 3 }, 1000, 800);
    expect(car.artboards.map((a) => [a.width, a.height])).toEqual([[1000, 800], [1000, 800], [1000, 800]]);
    expect(contenido({ kind: "icon" }, 512, 512).artboards[0]).toMatchObject({ width: 512, height: 512 });
  });

  it("el fondo elegido repinta o quita la capa de la plantilla", () => {
    const car = contenido({ kind: "carousel", formatId: "ig-carousel", slides: 3, fill: "#000000" }, 1080, 1350);
    expect(car.layers.filter((l) => l.name === "Fondo").map((l) => (l as { fill: string }).fill)).toEqual(["#000000", "#000000", "#000000"]);
    const clear = contenido({ kind: "icon", fill: null }, 1024, 1024);
    expect(clear.background).toBeNull();
    expect(clear.layers.some((l) => l.name === "Fondo")).toBe(false);
  });
});
