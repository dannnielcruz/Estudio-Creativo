import { describe, expect, it } from "vitest";
import {
  addComposition, addLayer, applyEase, applyMatrix, applyMotionPreset, bezierEase, buildPalette, clearLayerAnim,
  createDocument, deleteKeyframes, duplicateComposition, encodeApng, exportLottie, GifEncoder, getMotion, activeComp,
  linePath, lzwEncode, mixColor, motionPath, moveKeyframes, newLayerAnim, newPathLayer, newShapeLayer, newTextLayer,
  numAt, parseDocument, pathSampler, removeComposition, resolveFrame, serializeDocument, setKeyframeEase, setParent,
  setPropValue, setMatte, toggleAnimated, toggleKeyframe, updateComposition, valueAt, crc32, isAnimated, type StudioDocument,
  withComp, textOnPathGlyphs,
} from "./index";

function setup() {
  let d = createDocument({ width: 1000, height: 500, background: "#ffffff" });
  const a = newShapeLayer({ x: 100, y: 100, width: 200, height: 100 });
  const b = newShapeLayer({ x: 500, y: 200, width: 100, height: 100, shape: "ellipse" });
  d = addLayer(d, a); d = addLayer(d, b);
  return { d, a, b };
}
const comp = (d: StudioDocument) => activeComp(getMotion(d));

describe("suavizado", () => {
  it("lineal y extremos", () => {
    expect(bezierEase(0, 0, 1, 1, 0.3)).toBeCloseTo(0.3);
    expect(bezierEase(0.42, 0, 0.58, 1, 0)).toBe(0);
    expect(bezierEase(0.42, 0, 0.58, 1, 1)).toBe(1);
  });
  it("ease-in-out es simétrico y pasa por 0.5", () => {
    expect(bezierEase(0.42, 0, 0.58, 1, 0.5)).toBeCloseTo(0.5, 3);
    expect(bezierEase(0.42, 0, 0.58, 1, 0.25)).toBeLessThan(0.25);
  });
  it("permite rebasar con y > 1", () => {
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => bezierEase(0.34, 1.56, 0.64, 1, i / 50)));
    expect(peak).toBeGreaterThan(1.05);
  });
  it("retener salta al final del tramo", () => {
    expect(applyEase("hold", 0.99)).toBe(0);
    expect(applyEase("hold", 1)).toBe(1);
  });
});

describe("fotogramas clave", () => {
  it("el cronómetro crea un fotograma y editar en otro instante agrega otro", () => {
    const { d, a } = setup();
    let x = toggleAnimated(d, null, a.id, "x", 0);
    expect(isAnimated(comp(x).anims[a.id], "x")).toBe(true);
    x = setPropValue(x, null, a.id, "x", 300, 2);
    const tr = comp(x).anims[a.id].tracks.x!;
    expect(tr.map((k) => [k.t, k.v])).toEqual([[0, 0], [2, 300]]);
    expect(numAt(comp(x).anims[a.id], "x", 1)).toBeGreaterThan(0);
    expect(numAt(comp(x).anims[a.id], "x", 1)).toBeLessThan(300);
    expect(numAt(comp(x).anims[a.id], "x", 5)).toBe(300);
    expect(numAt(comp(x).anims[a.id], "x", -1)).toBe(0);
  });
  it("sin animar, cambia el valor fijo", () => {
    const { d, a } = setup();
    const x = setPropValue(d, null, a.id, "rotation", 45, 3);
    expect(numAt(comp(x).anims[a.id], "rotation", 0)).toBe(45);
    expect(comp(x).anims[a.id].tracks.rotation).toBeUndefined();
  });
  it("desactivar el cronómetro conserva el valor del instante", () => {
    const { d, a } = setup();
    let x = toggleAnimated(d, null, a.id, "opacity", 0);
    x = setPropValue(x, null, a.id, "opacity", 0, 2);
    x = toggleAnimated(x, null, a.id, "opacity", 2);
    expect(numAt(comp(x).anims[a.id], "opacity", 0)).toBe(0);
    expect(comp(x).anims[a.id].tracks.opacity).toBeUndefined();
  });
  it("toggleKeyframe alterna", () => {
    const { d, a } = setup();
    let x = toggleKeyframe(d, null, a.id, "y", 1);
    expect(comp(x).anims[a.id].tracks.y).toHaveLength(1);
    x = toggleKeyframe(x, null, a.id, "y", 1);
    expect(comp(x).anims[a.id].tracks.y).toBeUndefined();
  });
  it("mueve, cambia el suavizado y borra", () => {
    const { d, a } = setup();
    let x = toggleAnimated(d, null, a.id, "x", 0);
    x = setPropValue(x, null, a.id, "x", 100, 1);
    const ids = comp(x).anims[a.id].tracks.x!.map((k) => ({ layerId: a.id, prop: "x" as const, id: k.id }));
    x = moveKeyframes(x, null, [ids[1]], 1);
    expect(comp(x).anims[a.id].tracks.x![1].t).toBeCloseTo(2);
    x = setKeyframeEase(x, null, [ids[0]], "hold");
    expect(valueAt(comp(x).anims[a.id], "x", 1)).toBe(0);
    x = deleteKeyframes(x, null, [ids[0]]);
    expect(comp(x).anims[a.id].tracks.x).toHaveLength(1);
  });
  it("interpola colores", () => {
    expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080");
    const { d, a } = setup();
    let x = toggleAnimated(d, null, a.id, "color", 0);
    x = setPropValue(x, null, a.id, "color", "#ff0000", 0);
    x = toggleKeyframe(x, null, a.id, "color", 2);
    x = setPropValue(x, null, a.id, "color", "#0000ff", 2);
    expect(valueAt(comp(x).anims[a.id], "color", 0)).toBe("#ff0000");
    expect(valueAt(comp(x).anims[a.id], "color", 2)).toBe("#0000ff");
  });
});

describe("composiciones", () => {
  it("crea, duplica, edita y elimina", () => {
    const { d } = setup();
    let x = addComposition(d, { name: "B", fps: 24, duration: 3 }).doc;
    expect(getMotion(x).comps).toHaveLength(2);
    x = updateComposition(x, getMotion(x).activeId, { fps: 500, duration: -4 });
    expect(comp(x).fps).toBe(120);
    expect(comp(x).duration).toBeGreaterThan(0);
    x = duplicateComposition(x, getMotion(x).activeId);
    expect(getMotion(x).comps).toHaveLength(3);
    x = removeComposition(x, getMotion(x).activeId);
    expect(getMotion(x).comps).toHaveLength(2);
    const only = removeComposition(removeComposition(x, getMotion(x).comps[0].id), getMotion(x).comps[1].id);
    expect(getMotion(only).comps.length).toBeGreaterThanOrEqual(1);
  });
});

describe("transformación y emparentado", () => {
  it("mover desplaza el contenido", () => {
    const { d, a } = setup();
    const x = setPropValue(d, null, a.id, "x", 50, 0);
    const r = resolveFrame(x, comp(x), 0).get(a.id)!;
    expect(applyMatrix(r.matrix, 100, 100)).toEqual({ x: 150, y: 100 });
  });
  it("girar 90° gira alrededor del centro", () => {
    const { d, a } = setup();
    const x = setPropValue(d, null, a.id, "rotation", 90, 0);
    const r = resolveFrame(x, comp(x), 0).get(a.id)!;
    const p = applyMatrix(r.matrix, 200, 150); // el centro no se mueve
    expect(p.x).toBeCloseTo(200); expect(p.y).toBeCloseTo(150);
    const c = applyMatrix(r.matrix, 300, 150); // borde derecho -> abajo
    expect(c.x).toBeCloseTo(200); expect(c.y).toBeCloseTo(250);
  });
  it("escala respecto al ancla", () => {
    const { d, a } = setup();
    let x = setPropValue(d, null, a.id, "scaleX", 200, 0);
    x = setPropValue(x, null, a.id, "anchorX", -100, 0); // ancla en el borde izquierdo
    const r = resolveFrame(x, comp(x), 0).get(a.id)!;
    expect(applyMatrix(r.matrix, 100, 150).x).toBeCloseTo(100);
    expect(applyMatrix(r.matrix, 300, 150).x).toBeCloseTo(500);
  });
  it("el hijo sigue al principal", () => {
    const { d, a, b } = setup();
    let x = setParent(d, null, b.id, a.id);
    x = setPropValue(x, null, a.id, "x", 100, 0);
    const r = resolveFrame(x, comp(x), 0).get(b.id)!;
    expect(applyMatrix(r.matrix, 500, 200).x).toBeCloseTo(600);
  });
  it("rechaza ciclos de emparentado", () => {
    const { d, a, b } = setup();
    const x = setParent(d, null, b.id, a.id);
    const y = setParent(x, null, a.id, b.id);
    expect(comp(y).anims[a.id]?.parentId ?? null).toBeNull();
    expect(setParent(x, null, a.id, a.id)).toBe(x);
  });
  it("respeta entrada y salida de la capa", () => {
    const { d, a } = setup();
    const x = { ...d, motion: (() => { const m = getMotion(d); m.comps[0].anims[a.id] = { ...newLayerAnim(), inT: 1, outT: 2 }; return m; })() };
    expect(resolveFrame(x, comp(x), 0.5).get(a.id)!.visible).toBe(false);
    expect(resolveFrame(x, comp(x), 1.5).get(a.id)!.visible).toBe(true);
    expect(resolveFrame(x, comp(x), 2.5).get(a.id)!.visible).toBe(false);
  });
  it("quitar la animación suelta a los hijos", () => {
    const { d, a, b } = setup();
    let x = setParent(d, null, b.id, a.id);
    x = setPropValue(x, null, a.id, "x", 10, 0);
    x = clearLayerAnim(x, null, a.id);
    expect(comp(x).anims[b.id].parentId).toBeNull();
    expect(comp(x).anims[a.id]).toBeUndefined();
  });
});

describe("trayecto vectorial", () => {
  const line = () => newPathLayer({ x: 0, y: 0, subpaths: linePath(400, 0) });
  it("muestrea por longitud", () => {
    const s = pathSampler(line())!;
    expect(s.length).toBeCloseTo(400);
    expect(s.at(0.5).x).toBeCloseTo(200);
    expect(s.at(2).x).toBeCloseTo(400);
  });
  it("la capa sigue el trazado y se orienta", () => {
    let { d, a } = setup();
    const p = line();
    d = addLayer(d, p);
    const c0 = { ...comp(d) };
    let x = setPropValue(d, null, a.id, "pathT", 0, 0);
    x = withComp(x, null, (c) => ({ ...c, anims: { ...c.anims, [a.id]: { ...c.anims[a.id], pathLayerId: p.id, autoOrient: true } } }));
    x = toggleAnimated(x, null, a.id, "pathT", 0);
    x = setPropValue(x, null, a.id, "pathT", 100, 2);
    const r = resolveFrame(x, comp(x), 2).get(a.id)!;
    const c = applyMatrix(r.matrix, r.center.x, r.center.y);
    expect(c.x).toBeCloseTo(400); expect(c.y).toBeCloseTo(0);
    expect(motionPath(x, comp(x), a.id).length).toBeGreaterThan(10);
    void c0;
  });
});

describe("presets", () => {
  it("entrar por la izquierda termina en la posición original", () => {
    const { d, a } = setup();
    const x = applyMotionPreset(d, null, a.id, "slide-in-left", 0.5, 0.7);
    const an = comp(x).anims[a.id];
    expect(numAt(an, "x", 0)).toBeLessThan(-300);
    expect(numAt(an, "x", 1.2)).toBe(0);
    expect(numAt(an, "x", 4)).toBe(0);
  });
  it("aparecer + desvanecer componen", () => {
    let { d, a } = setup();
    d = applyMotionPreset(d, null, a.id, "fade-in", 0, 0.5);
    d = applyMotionPreset(d, null, a.id, "fade-out", 4, 0.5);
    const an = comp(d).anims[a.id];
    expect(numAt(an, "opacity", 0)).toBe(0);
    expect(numAt(an, "opacity", 2)).toBe(100);
    expect(numAt(an, "opacity", 4.5)).toBe(0);
  });
  it("pop supera 100% y termina en 100%", () => {
    const { d, a } = setup();
    const an = comp(applyMotionPreset(d, null, a.id, "pop", 0, 0.6)).anims[a.id];
    const peak = Math.max(...Array.from({ length: 30 }, (_, i) => numAt(an, "scaleX", (i / 30) * 0.6)));
    expect(peak).toBeGreaterThan(100);
    expect(numAt(an, "scaleX", 0.6)).toBe(100);
    expect(numAt(an, "scaleX", 0)).toBe(0);
  });
  it("rebote rebota y asienta", () => {
    const { d, a } = setup();
    const an = comp(applyMotionPreset(d, null, a.id, "bounce-in", 0, 1.2)).anims[a.id];
    expect(numAt(an, "y", 0)).toBeLessThan(-100);
    expect(numAt(an, "y", 1.2)).toBeCloseTo(0);
    expect(an.tracks.y!.length).toBeGreaterThan(5);
  });
  it("máquina de escribir solo aplica a texto", () => {
    let { d, a } = setup();
    expect(applyMotionPreset(d, null, a.id, "typewriter", 0, 1)).toBe(d);
    const t = newTextLayer({ x: 10, y: 10, text: "Hola" });
    d = addLayer(d, t);
    const an = comp(applyMotionPreset(d, null, t.id, "typewriter", 0, 1)).anims[t.id];
    expect(numAt(an, "reveal", 0)).toBe(0);
    expect(numAt(an, "reveal", 0.5)).toBeCloseTo(50, 0);
    expect(numAt(an, "reveal", 2)).toBe(100);
  });
  it("preset desconocido o capa inexistente no cambia nada", () => {
    const { d, a } = setup();
    expect(applyMotionPreset(d, null, a.id, "nope", 0)).toBe(d);
    expect(applyMotionPreset(d, null, "x", "pop", 0)).toBe(d);
  });
});

describe("serialización", () => {
  it("guarda y reabre la animación", () => {
    let { d, a } = setup();
    d = applyMotionPreset(d, null, a.id, "pop", 0, 0.5);
    d = setPropValue(d, null, a.id, "color", "#ff0000", 0);
    const back = parseDocument(serializeDocument(d));
    expect(comp(back).anims[a.id].tracks.scaleX).toHaveLength(2);
    expect(comp(back).anims[a.id].values.color).toBe("#ff0000");
    expect(numAt(comp(back).anims[a.id], "scaleX", 0.25)).toBeCloseTo(numAt(comp(d).anims[a.id], "scaleX", 0.25));
  });
  it("proyectos sin motion siguen abriendo", () => {
    const { d } = setup();
    const back = parseDocument(serializeDocument(d));
    expect(getMotion(back).comps).toHaveLength(1);
  });
  it("sanea datos dañados", () => {
    const { d, a } = setup();
    const json = JSON.parse(serializeDocument(d));
    json.version = 2; json.document.motion = { comps: [{ id: "c", fps: 9999, duration: "x", anims: { [a.id]: { tracks: { x: [{ t: 1, v: "oops", ease: [1] }, { nope: 1 }] }, parentId: 5 } } }] };
    const back = parseDocument(JSON.stringify(json));
    const c = getMotion(back).comps[0];
    expect(c.fps).toBe(120); expect(c.duration).toBe(5);
    expect(c.anims[a.id].tracks.x).toHaveLength(1);
    expect(c.anims[a.id].parentId).toBeNull();
  });
});

describe("Lottie", () => {
  it("exporta capas, transformaciones y suavizados", () => {
    let { d, a, b } = setup();
    d = applyMotionPreset(d, null, a.id, "slide-in-left", 0, 1);
    d = applyMotionPreset(d, null, b.id, "pop", 0, 0.5);
    d = setParent(d, null, b.id, a.id);
    const { json, warnings } = exportLottie(d, comp(d));
    expect(json.fr).toBe(30); expect(json.w).toBe(1000); expect(json.op).toBe(150);
    expect(json.layers).toHaveLength(3); // 2 capas + fondo
    const la = json.layers.find((l: any) => l.nm === a.name && l.ind === 2) ?? json.layers[1];
    expect(la.ks.p.s).toBe(true);
    expect(la.ks.p.x.a).toBe(1);
    expect(la.ks.p.x.k[0].o.x[0]).toBeCloseTo(0.16);
    expect(la.ks.p.x.k.at(-1).t).toBe(30);
    const lb = json.layers[0];
    expect(lb.parent).toBe(2);
    expect(lb.ks.s.a).toBe(1);
    expect(lb.shapes[0].it.some((i: any) => i.ty === "el")).toBe(true);
    expect(warnings).toEqual([]);
    expect(() => JSON.stringify(json)).not.toThrow();
  });
  it("avisa de lo que no puede representar", () => {
    let { d } = setup();
    const t = newTextLayer({ x: 10, y: 10, text: "Hola" });
    d = addLayer(d, t);
    d = applyMotionPreset(d, null, t.id, "typewriter", 0, 1);
    const { warnings, json } = exportLottie(d, comp(d));
    expect(warnings.some((w) => w.includes("máquina de escribir"))).toBe(true);
    expect(json.layers[0].ty).toBe(5);
    expect(json.fonts.list).toHaveLength(1);
  });
  it("exporta trazados con curvas", () => {
    let { d } = setup();
    const p = newPathLayer({ x: 10, y: 20, subpaths: [{ closed: true, nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 10, outY: 0 }, { x: 50, y: 0, inX: -10, inY: 0, outX: 0, outY: 0 }, { x: 25, y: 40, inX: 0, inY: 0, outX: 0, outY: 0 }] }], fill: "#ff0000", stroke: "#000000", strokeWidth: 3 });
    d = addLayer(d, p);
    const { json } = exportLottie(d, comp(d));
    const sh = json.layers[0].shapes[0].it.find((i: any) => i.ty === "sh");
    expect(sh.ks.k.v[0]).toEqual([10, 20]);
    expect(sh.ks.k.o[0]).toEqual([10, 0]);
    expect(sh.ks.k.c).toBe(true);
  });
});

// --- GIF: decodificador mínimo para comprobar el viaje de ida y vuelta ---
function lzwDecode(data: Uint8Array, minCode: number, n: number): number[] {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1; let dict: number[][] = []; const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[eoi] = []; size = minCode + 1; };
  reset();
  const out: number[] = []; let bits = 0, cur = 0, pos = 0; let prev: number[] | null = null;
  while (out.length < n) {
    while (bits < size) { if (pos >= data.length) return out; cur |= data[pos++] << bits; bits += 8; }
    const code = cur & ((1 << size) - 1); cur >>>= size; bits -= size;
    if (code === clear) { reset(); prev = null; continue; }
    if (code === eoi) break;
    let entry: number[];
    if (code < dict.length && dict[code]) entry = dict[code]; else entry = [...prev!, prev![0]];
    out.push(...entry);
    if (prev) { dict.push([...prev, entry[0]]); if (dict.length === (1 << size) && size < 12) size++; }
    prev = entry;
  }
  return out;
}

describe("GIF", () => {
  it("LZW ida y vuelta con datos repetitivos y aleatorios", () => {
    const rnd = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919 + (i >> 3)) % 256);
    const rep = new Uint8Array(20000).map((_, i) => (i >> 5) % 4);
    for (const src of [rnd, rep]) {
      const enc = lzwEncode(src, 8);
      expect(lzwDecode(enc, 8, src.length)).toEqual(Array.from(src));
    }
  });
  it("genera un GIF válido con paleta y fotogramas", () => {
    const w = 8, h = 6;
    const mk = (r: number, g: number, b: number) => { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = b; px[i * 4 + 3] = 255; } return px; };
    const frames = [mk(255, 0, 0), mk(0, 255, 0), mk(0, 0, 255)];
    const pal = buildPalette(frames.map((data) => ({ data })));
    const enc = new GifEncoder({ width: w, height: h, palette: pal, fps: 30 });
    frames.forEach((f) => enc.addFrame(f));
    const gif = enc.finish();
    expect(String.fromCharCode(...gif.subarray(0, 6))).toBe("GIF89a");
    expect(gif[gif.length - 1]).toBe(0x3b);
    expect(gif[6] | (gif[7] << 8)).toBe(w);
    // cuenta de imágenes (0x2c) tras los descriptores de control
    let imgs = 0; for (let i = 13 + 768; i < gif.length; i++) if (gif[i] === 0x21 && gif[i + 1] === 0xf9) imgs++;
    expect(imgs).toBe(3);
  });
  it("la paleta distingue colores muy distintos", () => {
    const px = new Uint8ClampedArray(4 * 4); [[255, 0, 0], [0, 0, 255], [0, 255, 0], [255, 255, 255]].forEach((c, i) => { px.set([...c, 255], i * 4); });
    const pal = buildPalette([{ data: px }]);
    const near = (c: number[]) => { let best = 1e9; for (let i = 0; i < 255; i++) best = Math.min(best, (pal[i * 3] - c[0]) ** 2 + (pal[i * 3 + 1] - c[1]) ** 2 + (pal[i * 3 + 2] - c[2]) ** 2); return best; };
    expect(near([255, 0, 0])).toBeLessThan(400); expect(near([0, 0, 255])).toBeLessThan(400);
  });
  it("conserva transparencia con índice reservado", () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]);
    const pal = buildPalette([{ data: px }]);
    const enc = new GifEncoder({ width: 2, height: 1, palette: pal, fps: 10, transparent: true });
    enc.addFrame(px);
    const gif = enc.finish();
    const gce = gif.indexOf(0xf9, 13 + 768);
    expect(gif[gce + 2] & 1).toBe(1);
    expect(gif[gce + 5]).toBe(255);
  });
});

// --- APNG ---
function stored(raw: Uint8Array): Uint8Array {
  const out: number[] = [0x78, 0x01, 1, raw.length & 255, raw.length >> 8, ~raw.length & 255, (~raw.length >> 8) & 255, ...raw];
  let a = 1, b = 0; for (const x of raw) { a = (a + x) % 65521; b = (b + a) % 65521; }
  out.push((b >> 8) & 255, b & 255, (a >> 8) & 255, a & 255);
  return Uint8Array.from(out);
}
function tinyPng(w: number, h: number, rgba: number[]): Uint8Array {
  const raw: number[] = []; for (let y = 0; y < h; y++) { raw.push(0); for (let x = 0; x < w; x++) raw.push(...rgba); }
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const ch = (t: string, data: number[]) => { const body = [...t].map((c) => c.charCodeAt(0)).concat(data); return [...u32(data.length), ...body, ...u32(crc32(Uint8Array.from(body)))]; };
  return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...ch("IHDR", [...u32(w), ...u32(h), 8, 6, 0, 0, 0]), ...ch("IDAT", [...stored(Uint8Array.from(raw))]), ...ch("IEND", [])]);
}
describe("APNG", () => {
  it("empaqueta fotogramas con acTL, fcTL y fdAT", () => {
    const a = tinyPng(2, 2, [255, 0, 0, 255]), b = tinyPng(2, 2, [0, 255, 0, 255]), c = tinyPng(2, 2, [0, 0, 255, 255]);
    const out = encodeApng([a, b, c], 30);
    const types: string[] = []; const dv = new DataView(out.buffer);
    for (let pos = 8; pos < out.length;) { const len = dv.getUint32(pos); types.push(String.fromCharCode(...out.subarray(pos + 4, pos + 8))); pos += 12 + len; }
    expect(types).toEqual(["IHDR", "acTL", "fcTL", "IDAT", "fcTL", "fdAT", "fcTL", "fdAT", "IEND"]);
  });
  it("crc32 conocido", () => { expect(crc32(Uint8Array.from([..."123456789"].map((c) => c.charCodeAt(0))))).toBe(0xcbf43926); });
  it("rechaza PNG inválidos", () => { expect(() => encodeApng([new Uint8Array(10)], 30)).toThrow(); });
});

describe("mates de pista", () => {
  it("asigna, evita ciclos y se conserva al guardar", () => {
    const { d, a, b } = setup();
    let x = setMatte(d, null, a.id, { layerId: b.id, mode: "luma" });
    expect(comp(x).anims[a.id].matte).toEqual({ layerId: b.id, mode: "luma" });
    expect(setMatte(x, null, b.id, { layerId: a.id, mode: "alpha" })).toBe(x);
    expect(setMatte(x, null, a.id, { layerId: a.id, mode: "alpha" })).toBe(x);
    const back = parseDocument(serializeDocument(x));
    expect(comp(back).anims[a.id].matte).toEqual({ layerId: b.id, mode: "luma" });
    expect(comp(setMatte(x, null, a.id, null)).anims[a.id].matte).toBeUndefined();
  });
  it("Lottie avisa que no exporta mates", () => {
    const { d, a, b } = setup();
    const x = setMatte(d, null, a.id, { layerId: b.id, mode: "alpha" });
    expect(exportLottie(x, comp(x)).warnings.some((w) => w.includes("mate"))).toBe(true);
  });
});

describe("texto sobre trazado", () => {
  it("coloca las letras a lo largo y omite las que no caben", () => {
    const p = newPathLayer({ x: 10, y: 20, subpaths: linePath(100, 0) });
    const r = textOnPathGlyphs("abc", [10, 10, 10], p, 0, "left")!;
    expect(r.glyphs.map((g) => Math.round(g.x))).toEqual([15, 25, 35]);
    expect(r.glyphs[0].y).toBeCloseTo(20);
    expect(textOnPathGlyphs("abc", [10, 10, 10], p, 100, "left")!.glyphs).toHaveLength(0);
    const c = textOnPathGlyphs("abc", [10, 10, 10], p, 50, "center")!;
    expect(Math.round(c.glyphs[1].x)).toBe(60);
  });
});

describe("efectos animables", () => {
  it("interpola el desenfoque y la sombra, y solo pisa la sombra si se anima", () => {
    const { d, a } = setup();
    let x = toggleAnimated(d, null, a.id, "blur", 0);
    x = setPropValue(x, null, a.id, "blur", 0, 0);
    x = setPropValue(toggleKeyframe(x, null, a.id, "blur", 2), null, a.id, "blur", 20, 2);
    const at = (t: number) => resolveFrame(x, comp(x), t).get(a.id)!;
    expect(at(0).blur).toBeCloseTo(0);
    expect(at(2).blur).toBeCloseTo(20);
    expect(at(1).blur).toBeGreaterThan(0);
    expect(at(1).shadow).toBeNull();
    const y = setPropValue(d, null, a.id, "shadowX", 30, 0);
    expect(resolveFrame(y, comp(y), 0).get(a.id)!.shadow).toEqual({ dx: 30 });
    const back = parseDocument(serializeDocument(x));
    expect(comp(back).anims[a.id].tracks.blur).toHaveLength(2);
  });
});

describe("oscilación (wiggle)", () => {
  it("el ruido es suave, determinista y acotado", async () => {
    const { wiggleNoise } = await import("./motion");
    for (let x = 0; x < 20; x += 0.37) { const v = wiggleNoise(5, x); expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThanOrEqual(1); expect(wiggleNoise(5, x)).toBe(v); }
    expect(Math.abs(wiggleNoise(5, 3.001) - wiggleNoise(5, 3))).toBeLessThan(0.05);
    expect(wiggleNoise(1, 2.5)).not.toBe(wiggleNoise(2, 2.5));
  });
});
