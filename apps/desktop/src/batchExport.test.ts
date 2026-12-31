import { describe, expect, it } from "vitest";
import { writeWithoutOverwrite } from "./batchExport";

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
