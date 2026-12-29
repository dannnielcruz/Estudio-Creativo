import { describe, expect, it } from "vitest";
import { createDocument, newTextLayer, addLayer } from "./document";
import { canEmbed, extractFace, fontsUsed } from "./project/fonts";
import { openProject } from "./project/open";
import { writeProjectPackage } from "./project/package";

/** Tipografía mínima de mentira: cabecera sfnt y una tabla OS/2 con el `fsType` pedido. */
function sfnt(fsType: number): Uint8Array {
  const b = new Uint8Array(12 + 16 + 12), v = new DataView(b.buffer);
  v.setUint32(0, 0x00010000); v.setUint16(4, 1);
  b.set([0x4f, 0x53, 0x2f, 0x32], 12); v.setUint32(20, 28); v.setUint32(24, 12);
  v.setUint16(36, fsType);
  return b;
}
/** La misma cara metida en una colección `.ttc` de una sola entrada. */
function collection(face: Uint8Array): Uint8Array {
  const b = new Uint8Array(16 + face.length), v = new DataView(b.buffer);
  b.set([0x74, 0x74, 0x63, 0x66]); v.setUint32(8, 1); v.setUint32(12, 16);
  b.set(face, 16); v.setUint32(16 + 20, 16 + 28); // los desplazamientos de una colección son desde su inicio
  return b;
}

describe("fuentes dentro del proyecto", () => {
  it("encuentra las caras usadas en cualquier parte del documento, sin las genéricas", () => {
    const used = fontsUsed({
      layers: [{ fontFamily: "'Segoe UI', sans-serif", bold: true }, { fontFamily: "system-ui, sans-serif" }],
      ui: { nodes: [{ fontFamily: "Futura", fontWeight: 700 }] },
      brand: { fonts: { heading: "Didot, serif", body: "Futura" } },
    });
    expect(used.map((f) => `${f.family}|${f.bold}`)).toEqual(["Segoe UI|true", "Futura|true", "Didot|false", "Didot|true", "Futura|false"]);
  });

  it("respeta la licencia de la tipografía", () => {
    expect([0, 8].map((t) => canEmbed(sfnt(t)))).toEqual([true, true]);
    expect([2, 4, 0x200].map((t) => canEmbed(sfnt(t)))).toEqual([false, false, false]);
  });

  it("saca una cara de una colección como archivo suelto", () => {
    expect(extractFace(collection(sfnt(8)), 0)).toEqual(sfnt(8));
    expect(extractFace(collection(sfnt(8)), 3)).toBeNull();
  });

  it("viajan de ida y vuelta en el paquete", async () => {
    const doc = addLayer(createDocument({ name: "x", width: 100, height: 100 }), newTextLayer({ x: 0, y: 0, fontFamily: "Mi Fuente Ñ" }), null);
    const font = { family: "Mi Fuente Ñ", bold: false, italic: true, bytes: sfnt(0) };
    const opened = await openProject((await writeProjectPackage(doc, { fonts: [font] })).bytes);
    expect(opened.fonts).toEqual([font]);
    expect(opened.warnings).toEqual([]);
    expect((await openProject((await writeProjectPackage(doc)).bytes)).fonts).toEqual([]);
  });
});
