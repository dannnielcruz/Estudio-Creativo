import { describe, expect, it } from "vitest";
import { validateDocument } from "./project/check";
import { createDocument } from "./document";
import { sanitizeAudioFx } from "./videofx";

describe("estilos de carácter y ruido en el archivo", () => {
  it("se conservan al abrir y se descarta lo inválido", () => {
    const doc = { ...createDocument({ width: 100, height: 100 }), charStyles: [{ id: "a", name: "Título", style: { fontSize: 40, bold: true, color: "#ff0000" } }, { id: 3 }] };
    const out = validateDocument(JSON.parse(JSON.stringify(doc)), 51);
    expect(out.charStyles).toEqual([{ id: "a", name: "Título", style: { fontSize: 40, bold: true, color: "#ff0000" } }]);
  });
  it("la reducción de ruido se guarda solo si no es cero", () => {
    expect(sanitizeAudioFx({ denoise: 0.5 })).toMatchObject({ denoise: 0.5 });
    expect(sanitizeAudioFx({ denoise: 0 })).toBeUndefined();
  });
});
