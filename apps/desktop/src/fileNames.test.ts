import { describe, expect, it } from "vitest";

// Todos los módulos de la app y del documento. Solo interesan las rutas, no se cargan.
const files = Object.keys(import.meta.glob(["./**/*.{ts,tsx}", "../../../packages/document/src/**/*.{ts,tsx}"]));

describe("nombres de archivo", () => {
  it("ningún par de módulos se distingue solo por mayúsculas o por .ts/.tsx", () => {
    // Así los ve el disco de Mac y Windows: sin extensión y sin distinguir mayúsculas.
    const modules = files.map((f) => f.replace(/\.tsx?$/, "").toLowerCase());
    expect(files.length).toBeGreaterThan(100);
    expect(modules.filter((m, i) => modules.indexOf(m) !== i)).toEqual([]);
  });
});
