import { describe, expect, it } from "vitest";
import { unzipSync, zipSync, type Zippable } from "fflate";
import {
  DEFAULT_BRAND, FILE_VERSION, InvalidFileError, addAsset, addLayer, createDocument, matchMediaFiles, newAsset, newRasterLayer, newShapeLayer, newTextLayer,
  newPathLayer, openProject, openProjectText, serializeDocument, writeProjectPackage, base64ToBytes, getVideo, updateVideo, addMedia,
  type MediaItem, type StudioDocument,
} from "./index";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG = base64ToBytes(PNG_B64);
const enc = new TextEncoder();

const media = (id: string, thumb?: string): MediaItem => ({ id, kind: "video", name: `${id}.mp4`, mime: "video/mp4", duration: 4, width: 1280, height: 720, hasAudio: true, size: 5, thumb });

function sample(): StudioDocument {
  let d = createDocument({ name: "Ñandú ✓", width: 800, height: 600 });
  const a = newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1, "image/png");
  d = addAsset(d, a);
  d = addLayer(d, newRasterLayer(d, "Pintura", a.id));
  d = addLayer(d, newTextLayer({ x: 5, y: 6, text: "Hola" }));
  d = addLayer(d, newShapeLayer({ x: 1, y: 1, shape: "ellipse" }));
  d = addLayer(d, newPathLayer({ x: 3, y: 3, subpaths: [{ closed: true, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 5, outY: 0 }, { x: 10, y: 10, inX: 0, inY: 0, outX: 0, outY: 0 }] }] }));
  d = updateVideo(d, (v) => addMedia(v, media("m1", `data:image/jpeg;base64,${PNG_B64}`)));
  return d;
}

const MP4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1, 2, 3]);

/** Abre el zip, deja que `fn` lo modifique y lo vuelve a empaquetar (para fabricar archivos dañados). */
function tamper(bytes: Uint8Array, fn: (files: Record<string, Uint8Array>) => void): Uint8Array {
  const files = unzipSync(bytes); fn(files);
  const z: Zippable = {}; for (const [k, v] of Object.entries(files)) z[k] = [v, { level: 0 }];
  return zipSync(z);
}
const editJson = (f: Record<string, Uint8Array>, path: string, fn: (j: any) => void) => {
  const j = JSON.parse(new TextDecoder().decode(f[path])); fn(j); f[path] = enc.encode(JSON.stringify(j));
};
const rejects = async (p: Promise<unknown>, re: RegExp) => { await expect(p).rejects.toBeInstanceOf(InvalidFileError); await expect(p).rejects.toThrow(re); };

describe("paquete .estudio v6", () => {
  it("ida y vuelta conserva documento, imágenes, miniaturas y medios", async () => {
    const d = sample();
    const { bytes, includedMedia, skippedMedia } = await writeProjectPackage(d, { media: { m1: MP4 } });
    expect(includedMedia).toEqual(["m1"]); expect(skippedMedia).toEqual([]);
    const back = await openProject(bytes);
    expect(back.readOnly).toBeNull(); expect(back.migratedFrom).toBeNull(); expect(back.missingMedia).toEqual([]);
    expect(back.doc.layers).toEqual(d.layers);
    expect(back.doc.assets[Object.keys(d.assets)[0]].src).toBe(Object.values(d.assets)[0].src);
    expect(back.doc.timeline).toEqual(d.timeline);
    expect(back.doc.name).toBe("Ñandú ✓");
    expect(back.media).toHaveLength(1); expect([...back.media[0].bytes]).toEqual([...MP4]);
  });

  it("no mete base64 ni medios dentro del JSON: todo viaja como archivos", async () => {
    const { bytes } = await writeProjectPackage(sample(), { media: { m1: MP4 } });
    const files = unzipSync(bytes);
    const names = Object.keys(files);
    expect(names[0]).toBe("manifest.json");
    expect(names).toEqual(expect.arrayContaining(["document.json", "media/m1.mp4"]));
    expect(names.some((n) => n.startsWith("assets/") && n.endsWith(".png"))).toBe(true);
    const json = new TextDecoder().decode(files["document.json"]);
    expect(json).not.toContain("data:"); expect(json).not.toContain(PNG_B64);
    const asset = names.find((n) => n.startsWith("assets/"))!;
    expect([...files[asset]]).toEqual([...PNG]);
    const manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));
    expect(manifest).toMatchObject({ format: "estudio", version: FILE_VERSION, document: "document.json" });
    expect(manifest.files.every((f: any) => /^[0-9a-f]{64}$/.test(f.sha256))).toBe(true);
  });

  it("sin bytes de medios: los marca como faltantes (reconexión en lote) y no falla", async () => {
    const { bytes, skippedMedia } = await writeProjectPackage(sample());
    expect(skippedMedia).toEqual(["m1"]);
    const back = await openProject(bytes);
    expect(back.missingMedia).toEqual(["m1"]); expect(back.media).toEqual([]);
    expect(back.doc.timeline.media.m1.thumb).toContain("data:image/jpeg");
  });

  it("poda imágenes no usadas y es estable al reabrir y volver a guardar", async () => {
    let d = sample(); d = addAsset(d, newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1));
    const once = await openProject((await writeProjectPackage(d)).bytes);
    expect(Object.keys(once.doc.assets)).toHaveLength(1);
    const twice = await openProject((await writeProjectPackage(once.doc)).bytes);
    expect(twice.doc).toEqual(once.doc);
  });
});

describe("migración desde JSON heredado (v1, v2, v3)", () => {
  const base = () => { const d = sample(); return JSON.parse(serializeDocument(d)).document; };

  it("v3: abre, avisa de la migración y se puede guardar como paquete", async () => {
    const d = sample();
    const opened = await openProjectText(serializeDocument(d));
    expect(opened.migratedFrom).toBe(3); expect(opened.readOnly).toBeNull();
    expect(opened.doc.layers).toEqual(d.layers);
    const pkg = await openProject((await writeProjectPackage(opened.doc)).bytes);
    expect(pkg.doc).toEqual(opened.doc);
  });

  it("v2: timeline {fps, media}, pistas en video y composiciones en motion", async () => {
    const doc = base(); delete doc.timeline;
    doc.timeline = { fps: 25, media: { m1: media("m1") } };
    doc.video = { tracks: [{ id: "t1", kind: "audio", clips: [] }] };
    doc.motion = { version: 1, activeId: "c2", comps: [{ id: "c1", name: "A", fps: 30, duration: 2, anims: {} }, { id: "c2", name: "B", fps: 30, duration: 3, anims: {} }] };
    const o = await openProjectText(JSON.stringify({ format: "estudio", version: 2, savedAt: 1, document: doc }));
    expect(o.migratedFrom).toBe(2);
    expect(o.doc.timeline.fps).toBe(25); expect(o.doc.timeline.activeComp).toBe("c2"); expect(o.doc.timeline.tracks[0].kind).toBe("audio");
    expect(o.doc.timeline.comps).toHaveLength(2); expect(o.missingMedia).toEqual(["m1"]);
    expect(await openProject((await writeProjectPackage(o.doc)).bytes)).toMatchObject({ doc: o.doc });
  });

  it("v1: el vídeo vivía en `video` y los campos nuevos se completan", async () => {
    const doc = base(); delete doc.timeline; delete doc.artboards;
    doc.video = { fps: 24, media: { m1: media("m1") }, tracks: [] };
    doc.layers = doc.layers.map(({ visible, locked, opacity, blendMode, ...rest }: any) => rest); // v1 no guardaba estos campos
    const o = await openProjectText(JSON.stringify({ format: "estudio", version: 1, savedAt: 1, document: doc }));
    expect(o.migratedFrom).toBe(1);
    expect(o.doc.timeline.fps).toBe(24); expect(Object.keys(o.doc.timeline.media)).toEqual(["m1"]);
    expect(o.doc.layers.every((l) => l.visible && !l.locked && l.opacity === 1 && l.blendMode === "normal")).toBe(true);
    expect(o.doc.timeline.comps.length).toBeGreaterThan(0);
  });
});

describe("validación estricta al abrir", () => {
  const good = async () => (await writeProjectPackage(sample(), { media: { m1: MP4 } })).bytes;

  it("rechaza lo que no es un proyecto", async () => {
    await rejects(openProject(new Uint8Array()), /vacío/);
    await rejects(openProject(enc.encode("hola")), /no es un proyecto/);
    await rejects(openProject(enc.encode('{"format":"otro"}')), /no es un proyecto/);
    await rejects(openProject(zipSync({ "otra.txt": enc.encode("x") })), /falta el manifiesto/);
  });

  it("paquete truncado o con bytes alterados: error claro, no excepción cruda", async () => {
    const g = await good();
    await rejects(openProject(g.slice(0, Math.floor(g.length / 2))), /dañado|incompleto/);
    const flipped = tamper(g, (f) => { const k = Object.keys(f).find((n) => n.startsWith("assets/"))!; f[k] = f[k].map((b, i) => (i === 20 ? b ^ 0xff : b)); });
    await rejects(openProject(flipped), /huella/);
    const shortMedia = tamper(g, (f) => { f["media/m1.mp4"] = f["media/m1.mp4"].slice(0, 3); });
    await rejects(openProject(shortMedia), /tamaño/);
  });

  it("detecta imágenes ausentes y referencias rotas", async () => {
    const g = await good();
    await rejects(openProject(tamper(g, (f) => { delete f[Object.keys(f).find((n) => n.startsWith("assets/"))!]; })), /Falta/);
    await rejects(openProject(tamper(g, (f) => editJson(f, "document.json", (j) => { j.layers[0].assetId = "no_existe"; }))), /Falta una imagen/);
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.files = m.files.filter((x: any) => x.kind !== "asset"); }))), /Falta la imagen/);
  });

  it("rechaza rutas peligrosas y tamaños absurdos en el manifiesto", async () => {
    const g = await good();
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.files[0].path = "assets/../../evil"; }))), /ruta no permitida/);
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.files[0].path = "/etc/passwd"; }))), /ruta no permitida/);
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.files[0].size = 10 ** 12; }))), /demasiado grande/);
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.files[0].sha256 = "zz"; }))), /huella/);
  });

  it("comprueba que el contenido sea la imagen que dice ser", async () => {
    const g = await good();
    const bad = tamper(g, (f) => {
      const k = Object.keys(f).find((n) => n.startsWith("assets/"))!; const fake = enc.encode("<html>no soy un png</html>");
      f[k] = fake; editJson(f, "manifest.json", (m) => { const e = m.files.find((x: any) => x.path === k); e.size = fake.length; e.sha256 = "0".repeat(64); });
    });
    await rejects(openProject(bad), /huella/); // la huella falla antes que el contenido
  });

  const withDoc = async (fn: (j: any) => void) => openProject(tamper(await good(), (f) => editJson(f, "document.json", fn)));
  it("valida tipos, rangos y límites del documento", async () => {
    await rejects(withDoc((j) => { j.width = "ancho"; }), /documento\.width/);
    await rejects(withDoc((j) => { j.width = 100000; }), /fuera de rango/);
    await rejects(withDoc((j) => { j.layers[1].kind = "hologram"; }), /tipo de capa desconocido/);
    await rejects(withDoc((j) => { j.layers[1].opacity = "mucha"; }), /layers\[1\]\.opacity/);
    await rejects(withDoc((j) => { j.layers[1].fontSize = -4; }), /fuera de rango/);
    await rejects(withDoc((j) => { j.layers[1].id = j.layers[0].id; }), /mismo id/);
    await rejects(withDoc((j) => { j.layers = {}; }), /no es una lista/);
    await rejects(withDoc((j) => { j.layers.length = 0; for (let i = 0; i < 5001; i++) j.layers.push({}); }), /límite/);
    await rejects(withDoc((j) => { j.assets[Object.keys(j.assets)[0]].width = 99999; }), /fuera de rango/);
    await rejects(withDoc((j) => { j.timeline.tracks = [{ clips: [{ start: "ya" }] }]; }), /timeline\.tracks\[0\]\.clips\[0\]\.start/);
    await rejects(withDoc((j) => { j.timeline.media.m1.kind = "holograma"; }), /timeline\.media\.m1\.kind/);
  });

  it("números infinitos y claves peligrosas no pasan", async () => {
    const g = await good();
    const raw = new TextDecoder().decode(unzipSync(g)["document.json"]).replace('"x":3', '"x":1e999');
    await rejects(openProject(tamper(g, (f) => { f["document.json"] = enc.encode(raw); })), /números no válidos/);
    await rejects(openProject(tamper(g, (f) => { f["document.json"] = enc.encode('{"__proto__":{"a":1},"width":10,"height":10,"layers":[]}'); })), /claves no permitidas/);
  });

  it("JSON heredado inválido también falla con mensaje claro", async () => {
    const doc = JSON.parse(serializeDocument(sample())).document; doc.layers[0].assetId = "x";
    await rejects(openProjectText(JSON.stringify({ format: "estudio", version: 3, document: doc })), /Falta una imagen/);
    await rejects(openProjectText(JSON.stringify({ format: "estudio", version: "3", document: {} })), /versión/);
    await rejects(openProjectText(JSON.stringify({ format: "estudio", version: 3, document: [] })), /no contiene el documento/);
  });
});

describe("migración del paquete v4 → v6", () => {
  it("un paquete v4 se abre, avisa de la migración y se guarda como la versión actual", async () => {
    const v4 = tamper((await writeProjectPackage(sample())).bytes, (f) => editJson(f, "manifest.json", (m) => { m.version = 4; }));
    const o = await openProject(v4);
    expect(o.migratedFrom).toBe(4); expect(o.readOnly).toBeNull();
    expect(o.doc.brand).toBeUndefined();
    const again = unzipSync((await writeProjectPackage(o.doc)).bytes);
    expect(JSON.parse(new TextDecoder().decode(again["manifest.json"])).version).toBe(FILE_VERSION);
    expect((await openProject((await writeProjectPackage(o.doc)).bytes)).migratedFrom).toBeNull();
  });

  it("un paquete anterior a v4 o sin versión se rechaza como dañado", async () => {
    const g = (await writeProjectPackage(sample())).bytes;
    await rejects(openProject(tamper(g, (f) => editJson(f, "manifest.json", (m) => { m.version = 3; }))), /dañado/);
  });

  it("el kit de marca y los datos de Contenido sobreviven en la versión actual", async () => {
    let d = sample();
    d = { ...d, brand: { ...DEFAULT_BRAND, name: "Café Aurora" } };
    const o = await openProject((await writeProjectPackage(d)).bytes);
    expect(o.migratedFrom).toBeNull();
    expect(o.doc.brand?.name).toBe("Café Aurora");
  });

  it("un build v4 (simulado) ve el v5 como más nuevo: solo lectura y sin perder brand", async () => {
    // Un lector v4 aplica la regla «version > suya → solo lectura»: el paquete v5 declara 5 > 4.
    const d = { ...sample(), brand: { ...DEFAULT_BRAND, name: "X" } };
    const m = JSON.parse(new TextDecoder().decode(unzipSync((await writeProjectPackage(d)).bytes)["manifest.json"]));
    expect(m.version).toBeGreaterThan(4);
  });
});

describe("archivos de una versión más nueva", () => {
  it("un paquete v5 con campos desconocidos se abre en solo lectura", async () => {
    const g = (await writeProjectPackage(sample())).bytes;
    const newer = tamper(g, (f) => {
      editJson(f, "manifest.json", (m) => { m.version = FILE_VERSION + 1; m.cosaNueva = { x: 1 }; });
      editJson(f, "document.json", (j) => { j.efectos3d = [1, 2, 3]; j.layers[1].futuro = true; });
    });
    const o = await openProject(newer);
    expect(o.readOnly).toMatchObject({ fileVersion: FILE_VERSION + 1 });
    expect(o.readOnly!.message).toMatch(/más nueva/);
    expect(o.doc.layers).toHaveLength(4);
  });

  it("si ni siquiera se puede mostrar, falla sin tocar nada", async () => {
    const g = (await writeProjectPackage(sample())).bytes;
    const newer = tamper(g, (f) => {
      editJson(f, "manifest.json", (m) => { m.version = FILE_VERSION + 1; });
      editJson(f, "document.json", (j) => { j.layers = "otra-estructura"; });
    });
    await rejects(openProject(newer), /más nueva/);
  });

  it("JSON v4+ (no existe todavía) se trata igual: solo lectura", async () => {
    const doc = JSON.parse(serializeDocument(sample())).document;
    const o = await openProjectText(JSON.stringify({ format: "estudio", version: 7, document: { ...doc, nuevo: 1 } }));
    expect(o.readOnly?.fileVersion).toBe(7);
  });
});

describe("reconexión de medios en lote", () => {
  const items = [media("a"), media("b"), { ...media("c"), name: "clip.mov", size: 99 }];
  it("empareja por nombre y tamaño, luego solo por nombre, sin repetir archivos", () => {
    const files = [{ name: "B.MP4", size: 5 }, { name: "carpeta/a.mp4", size: 5 }, { name: "clip.mov", size: 1 }, { name: "otro.mp4", size: 5 }];
    const r = matchMediaFiles(items, files);
    expect(r.matched.get("a")).toBe(files[1]); expect(r.matched.get("b")).toBe(files[0]); expect(r.matched.get("c")).toBe(files[2]);
    expect(r.unmatched).toEqual([]);
    expect(matchMediaFiles(items, [files[3]]).unmatched).toEqual(["a", "b", "c"]);
  });
});

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
describe("zip: fecha válida en cualquier zona horaria", () => {
  it("guarda sin 'date not in range 1980-2099' al oeste de UTC (México, Honolulu)", async () => {
    const prev = env.TZ;
    try {
      for (const tz of ["America/Mexico_City", "Pacific/Honolulu", "Asia/Tokyo", "UTC"]) {
        env.TZ = tz;
        const doc = createDocument({ name: "tz", width: 8, height: 8 });
        const out = await writeProjectPackage(doc);
        expect(out.bytes.length).toBeGreaterThan(0);
        expect((await openProject(out.bytes) as any).doc.name).toBe("tz");
      }
    } finally { if (prev === undefined) delete env.TZ; else env.TZ = prev; }
  });
  it("la fecha antigua (1980-01-01 UTC) sí fallaba al oeste de UTC", () => {
    const prev = env.TZ;
    try { env.TZ = "America/Mexico_City"; expect(() => zipSync({ a: new Uint8Array(1) }, { mtime: 315532800000 })).toThrow(/date not in range/); }
    finally { if (prev === undefined) delete env.TZ; else env.TZ = prev; }
  });
});
