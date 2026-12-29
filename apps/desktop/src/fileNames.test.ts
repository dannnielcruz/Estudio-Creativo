import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Todos los módulos bajo `dir`, sin extensión y en minúsculas: así los ve el disco de Mac y Windows. */
function modules(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : modules(path);
    return /\.tsx?$/.test(e.name) ? [path.replace(/\.tsx?$/, "").toLowerCase()] : [];
  });
}

describe("nombres de archivo", () => {
  it("ningún par de módulos se distingue solo por mayúsculas o por .ts/.tsx", () => {
    const all = [join(__dirname), join(__dirname, "../../../packages/document/src")].flatMap(modules);
    expect(all.filter((m, i) => all.indexOf(m) !== i)).toEqual([]);
  });
});
