import { expect, test } from "@playwright/test";
import { boot } from "./helpers";
import path from "node:path";

test.describe("Importar PSD", () => {
  test("abre un PSD con capas, grupo, texto, opacidad, mezcla y visibilidad", async ({ page }) => {
    const errors = await boot(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
    await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.psd"));
    await page.waitForFunction(() => (window as any).__studio.useApp.getState().doc?.layers.length >= 4);
    const info = await page.evaluate(() => {
      const d = (window as any).__studio.useApp.getState().doc;
      return {
        w: d.width,
        h: d.height,
        workspace: (window as any).__studio.useApp.getState().workspace,
        groups: d.groups?.map((g: any) => g.name),
        layers: d.layers.map((l: any) => ({
          name: l.name,
          kind: l.kind,
          visible: l.visible,
          opacity: l.opacity,
          blend: l.blendMode,
          text: l.text,
          color: l.color,
          size: l.fontSize,
          bold: l.bold,
          groupId: l.groupId ?? null,
        })),
      };
    });
    expect(info.w).toBe(200);
    expect(info.h).toBe(120);
    expect(info.workspace).toBe("foto");
    const by = (n: string) => info.layers.find((l: any) => l.name === n)!;
    expect(by("Fondo azul").kind).toBe("raster");
    expect(by("Cuadro rojo")).toMatchObject({ blend: "multiply", visible: true });
    expect(by("Cuadro rojo").opacity).toBeCloseTo(0.5, 1);
    expect(by("Cuadro oculto").visible).toBe(false);
    expect(by("Título")).toMatchObject({ kind: "text", text: "Hola PSD", color: "#ff8000", size: 24, bold: true });
    expect(info.groups).toContain("Grupo formas");
    expect(by("Cuadro rojo").groupId).toBeTruthy();
    expect(by("Cuadro rojo").groupId).toBe(by("Cuadro oculto").groupId);
    expect(errors).toEqual([]);
  });
});
