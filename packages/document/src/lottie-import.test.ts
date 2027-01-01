import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { createDocument, newShapeLayer, addLayer } from "./document";
import { addLottie, importLottie, readLottieFile } from "./lottie-import";
import { activeComp, getMotion, resolveFrame, sanitizeMotion } from "./motion";

const solid = (ind: number, extra: object = {}) => ({ ty: 1, ind, nm: `S${ind}`, sc: "#ff0000", sw: 10, sh: 10, ks: {}, ip: 0, op: 30, st: 0, ...extra });
const file = (layers: unknown[], assets: unknown[] = []) => ({ fr: 30, ip: 0, op: 30, w: 100, h: 50, layers, assets });

describe("importar Lottie", () => {
  it("rechaza lo que no es Lottie", () => {
    expect(() => importLottie({ hola: 1 })).toThrow(/Lottie/);
    expect(() => importLottie(file([]))).toThrow(/capas/);
  });
  it("lee un paquete .lottie con su imagen dentro", () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const json = file([{ ty: 2, ind: 1, refId: "a", ks: {}, ip: 0, op: 30 }], [{ id: "a", w: 4, h: 4, u: "/images/", p: "x.png", e: 0 }]);
    const zip = zipSync({ "manifest.json": strToU8("{}"), "animations/uno.json": strToU8(JSON.stringify(json)), "images/x.png": png });
    const res = importLottie(readLottieFile(zip));
    expect(Object.values(res.assets)[0]!.src.startsWith("data:image/png;base64,")).toBe(true);
  });
  it("corta las precomposiciones que se contienen a sí mismas y no acepta bombas", () => {
    const loop = [{ id: "p", layers: [{ ty: 0, ind: 1, refId: "p", ks: {} }, solid(2)] }];
    const res = importLottie(file([{ ty: 0, ind: 1, refId: "p", ks: {}, ip: 0, op: 30 }], loop));
    expect(res.warnings.join(" ")).toContain("a sí misma");
    const many = [{ id: "p", layers: Array.from({ length: 400 }, (_, i) => solid(i + 1)) }];
    expect(() => importLottie(file([0, 1, 2].map((i) => ({ ty: 0, ind: i + 1, refId: "p", ks: {} })), many))).toThrow(/demasiadas/);
  });
  it("en un proyecto con capas entra centrado, sin salirse y sin tocar lo que había", () => {
    let doc = createDocument({ width: 200, height: 200 });
    doc = addLayer(doc, newShapeLayer({ x: 0, y: 0 }), null);
    const before = doc.layers.length;
    const res = importLottie({ ...file([solid(1)]), w: 400, h: 100 });
    const out = addLottie(doc, res);
    expect(out.width).toBe(200);
    expect(out.layers.length).toBe(before + res.layers.length + 1);
    const comp = activeComp(getMotion(out));
    const m = resolveFrame(out, comp, 0).get(res.layers[0]!.id)!.matrix;
    // (0,0) del Lottie cae en (0, 75) a mitad de tamaño
    expect([m[0], m[4], m[5]]).toEqual([0.5, 0, 75]);
    expect(sanitizeMotion(getMotion(out))).toBeTruthy();
  });
});
