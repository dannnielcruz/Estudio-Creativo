import { describe, expect, it } from "vitest";
import { buildExif, embedExif, exifDate, exifFromShot, readExif, readTiffExif, tagText, type ExifData } from "./exif";
import { outputName, placeWatermark, safeName, uniqueName, writeWithoutOverwrite } from "./batch";

const ascii = (tag: number, s: string) => { const d = new TextEncoder().encode(s + "\0"); return { tag, type: 2, count: d.length, data: d }; };
const short = (tag: number, v: number) => ({ tag, type: 3, count: 1, data: new Uint8Array([v, 0]) });

/** Un original con cámara, orientación, nota del fabricante y ubicación. */
function original(): Uint8Array {
  const data: ExifData = {
    little: true, ifd0: [ascii(0x010f, "Canon"), ascii(0x0110, "EOS R6")],
    exif: [ascii(0x9003, "2026:05:04 10:11:12"), short(0x8827, 200)], gps: [ascii(0x0001, "N"), { tag: 2, type: 5, count: 3, data: new Uint8Array(24).fill(7) }],
  };
  return buildExif(data, { location: true, width: 100, height: 50 });
}

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
const png = (() => { const b = new Uint8Array(33 + 12); b.set([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]); b.set([0, 0, 0, 0, 73, 69, 78, 68], 33); return b; })();
const webp = (() => { const b = new Uint8Array(22); b.set([82, 73, 70, 70, 14, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32, 2, 0, 0, 0, 1, 2]); return b; })();

describe("datos de cámara", () => {
  it("se leen de vuelta en JPEG, PNG y WebP", () => {
    const src = readTiffExif(original())!;
    for (const image of [jpeg, png, webp]) {
      const out = embedExif(image, buildExif(src, { location: false, width: 64, height: 32 }), 64, 32)!;
      const back = readExif(out)!;
      expect(tagText(back.ifd0.find((t) => t.tag === 0x010f))).toBe("Canon");
      expect(exifDate(back)).toBe("2026-05-04");
      expect(back.gps).toEqual([]);
    }
  });
  it("la ubicación solo viaja si se pide", () => {
    const src = readTiffExif(original())!;
    expect(readTiffExif(buildExif(src, { location: true, width: 1, height: 1 }))!.gps).toHaveLength(2);
    const clean = buildExif(src, { location: false, width: 1, height: 1 });
    expect(readTiffExif(clean)!.gps).toEqual([]);
    expect(clean.join()).not.toContain(new Array(24).fill(7).join());
  });
  it("quita la orientación y las notas del fabricante, y pone el tamaño nuevo", () => {
    const src = readTiffExif(original())!;
    src.ifd0.push(short(0x0112, 6));
    src.exif.push({ tag: 0x927c, type: 7, count: 8, data: new Uint8Array(8) });
    const back = readTiffExif(buildExif(src, { location: false, width: 640, height: 480 }))!;
    expect(back.ifd0.some((t) => t.tag === 0x0112)).toBe(false);
    expect(back.exif.some((t) => t.tag === 0x927c)).toBe(false);
    expect(new DataView(back.exif.find((t) => t.tag === 0xa002)!.data.buffer).getUint32(0, true)).toBe(640);
  });
  it("sin EXIF o con datos rotos no falla", () => {
    expect(readExif(jpeg)).toBeNull();
    expect(readExif(new Uint8Array(100))).toBeNull();
    expect(readTiffExif(Uint8Array.from([0x49, 0x49, 42, 0, 255, 255, 255, 255]))).toBeNull();
  });
  it("con los datos de LibRaw arma lo básico", () => {
    const x = exifFromShot({ make: "Canon", model: "R6", lens: "RF 50", iso: 100, shutter: 1 / 200, aperture: 2.8, focal: 50 });
    expect(readTiffExif(buildExif(x, { location: false, width: 2, height: 2 }))!.exif.map((t) => t.tag)).toContain(0x829a);
  });
});

describe("lote", () => {
  it("nombres: plantilla, caracteres prohibidos y sin repetir", () => {
    expect(outputName("{fecha}_{n}_{nombre}", { name: "a", index: 0, total: 5, date: "2026-01-02" })).toBe("2026-01-02_01_a");
    expect(safeName('a/b:c*"d".')).toBe("a-b-c-d-");
    expect(safeName("CON")).toBe("CON-1");
    const taken = new Set<string>();
    expect([uniqueName(taken, "a", "jpg"), uniqueName(taken, "A", "jpg")]).toEqual(["a.jpg", "A-2.jpg"]);
  });
  it("la marca queda dentro de la foto en cada posición", () => {
    for (const pos of ["nw", "n", "se", "c"] as const) {
      const [p] = placeWatermark(1000, 500, 400, 100, 30, 4, pos);
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width).toBeLessThanOrEqual(1000); expect(p.y + p.height).toBeLessThanOrEqual(500);
    }
    expect(placeWatermark(1000, 500, 100, 1000, 90, 4, "c")[0].height).toBeLessThanOrEqual(500);
    expect(placeWatermark(1000, 500, 400, 100, 20, 4, "tile").length).toBeGreaterThan(4);
  });
});

describe("guardar el lote en una carpeta", () => {
  it("nunca pisa un archivo que ya existe", async () => {
    const disk = new Set(["a.jpg", "a-2.jpg"]);
    const write = async (name: string) => { if (disk.has(name)) throw new Error("failed to open file: File exists (os error 17)"); disk.add(name); };
    expect(await writeWithoutOverwrite("a.jpg", new Uint8Array(), write)).toBe("a-3.jpg");
  });
  it("otro error no se confunde con un nombre ocupado", async () => {
    await expect(writeWithoutOverwrite("a.jpg", new Uint8Array(), async () => { throw new Error("No space left on device (os error 28)"); })).rejects.toThrow("No space");
  });
});
