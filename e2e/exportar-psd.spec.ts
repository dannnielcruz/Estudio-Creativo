import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DOC, boot } from "./helpers";

// ag-psd vive en la app, no en la raíz.
const { readPsd, initializeCanvas } = createRequire(path.join(process.cwd(), "apps", "desktop", "package.json"))(
  "ag-psd",
) as typeof import("../apps/desktop/node_modules/ag-psd");
// En Node no hay lienzos: basta con dar los búferes de píxeles.
initializeCanvas(
  () => null as any,
  (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as any,
);
const OUT = mkdtempSync(path.join(tmpdir(), "estudio-psd-"));

async function openFixture(page: Page) {
  const errors = await boot(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.psd"));
  await page.waitForFunction(() => (window as any).__studio.useApp.getState().doc?.layers.length >= 4);
  return errors;
}

test("exporta a PSD conservando capas, grupos, opacidad, mezcla, máscara y texto, y avisa lo que pasa a imagen", async ({ page }) => {
  const errors = await openFixture(page);
  // Una forma (pasa a imagen), una máscara y una capa de ajuste.
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    st.commit("Preparar", (d: any) => {
      let next = D.addLayer(
        d,
        { ...D.newShapeLayer({ x: 10, y: 10, shape: "rect" }), name: "Forma", width: 40, height: 30, fill: "#00ff00" },
        null,
      );
      const c = document.createElement("canvas");
      c.width = 40;
      c.height = 30;
      c.getContext("2d")!.fillRect(0, 0, 20, 30);
      const asset = D.newAsset(c.toDataURL(), 40, 30, "image/png");
      next = D.addAsset(next, asset);
      const id = next.layers.at(-1).id;
      next = D.updateLayer(next, id, { mask: { assetId: asset.id, x: 0, y: 0, width: 40, height: 30, outside: 0, enabled: true } });
      return D.addLayer(
        next,
        {
          ...D.newRasterLayer(next, "Ajuste", null, { width: next.width, height: next.height }),
          adjustsBelow: true,
          adjustments: { ...D.defaultAdjustments(), exposure: 1 },
        },
        null,
      );
    });
  }, DOC);

  await page.getByRole("button", { name: "Exportar" }).first().click();
  await page.getByTestId("export-psd").click();
  const notes = page.getByTestId("psd-notes");
  await expect(notes).toContainText("Forma: forma vectorial: pasa a imagen");
  await expect(notes).toContainText("Ajuste: capa de ajuste");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("psd-export").click()]);
  expect(download.suggestedFilename()).toMatch(/\.psd$/);
  const file = path.join(OUT, "salida.psd");
  await download.saveAs(file);
  await expect(page.getByTestId("psd-dialog")).toHaveCount(0);

  const psd = readPsd(readFileSync(file), { useImageData: true, skipThumbnail: true }) as any;
  expect([psd.width, psd.height]).toEqual([200, 120]);
  const flat: any[] = [];
  const walk = (l: any[]) => l.forEach((x) => (flat.push(x), x.children && walk(x.children)));
  walk(psd.children);
  const by = (n: string) => flat.find((l) => l.name === n);
  expect(by("Grupo formas").children.map((c: any) => c.name)).toEqual(expect.arrayContaining(["Cuadro rojo", "Cuadro oculto"]));
  expect(by("Cuadro rojo").blendMode).toBe("multiply");
  expect(by("Cuadro rojo").opacity).toBeCloseTo(0.5, 1);
  expect(by("Cuadro oculto").hidden).toBe(true);
  expect(by("Título").text.text).toBe("Hola PSD");
  expect(by("Título").text.style.fontSize).toBe(24);
  expect(by("Forma").mask).toMatchObject({ left: 10, top: 10, right: 50, bottom: 40, defaultColor: 0 });
  const m = by("Forma").mask.imageData;
  expect(m.data[(15 * m.width + 5) * 4]).toBe(255); // visible a la izquierda
  expect(m.data[(15 * m.width + 30) * 4]).toBe(0); // oculto a la derecha
  expect(by("Ajuste (ajuste aplicado)")).toBeTruthy();
  expect(errors).toEqual([]);

  // Ida y vuelta: la propia app lo vuelve a abrir.
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome());
  const [again] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await again.setFiles(file);
  await page.waitForFunction(() => (window as any).__studio.useApp.getState().doc?.name === "salida");
  const names = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.map((l: any) => l.name));
  expect(names).toEqual(expect.arrayContaining(["Cuadro rojo", "Título", "Forma"]));
});
