import { expect, test, type Page } from "@playwright/test";
import { DOC, boot } from "./helpers";

async function scene(page: Page) {
  await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const R: any = await import(/* @vite-ignore */ "/src/raster.ts");
    await (window as any).__studio.useApp.getState().openDocument(D.createDocument({ width: 320, height: 200 }), "foto");
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#88b0d0";
    g.fillRect(0, 0, 320, 200);
    g.fillStyle = "#c01020";
    g.fillRect(60, 80, 40, 40);
    const asset = R.commitFull(null, c);
    const s = (window as any).__studio.useApp.getState();
    s.commit("Imagen", (d: any) => ({
      ...D.addAsset(d, asset),
      layers: [
        {
          id: "L1",
          kind: "raster",
          name: "a",
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: "normal",
          x: 0,
          y: 0,
          width: 320,
          height: 200,
          assetId: asset.id,
        },
      ],
    }));
    s.setActive("L1");
    s.setSelection({ x: 54, y: 74, width: 52, height: 52 });
  }, DOC);
}
const red = (page: Page, x: number, y: number) =>
  page.evaluate(
    async ([x, y]) => {
      const R: any = await import(/* @vite-ignore */ "/src/render.ts");
      const d = (window as any).__studio.useApp.getState().doc;
      await R.ensureAssets(d);
      const c = document.createElement("canvas");
      c.width = d.width;
      c.height = d.height;
      const g = c.getContext("2d")!;
      R.renderLayers(g, d);
      const p = g.getImageData(x, y, 1, 1).data;
      return p[0] > 150 && p[1] < 80;
    },
    [x, y],
  );

test("Foto: rellenar según el entorno quita el objeto y mover según contenido lo lleva a otro sitio", async ({ page }) => {
  const errors = await boot(page);
  await scene(page);
  await expect.poll(() => red(page, 80, 100)).toBe(true);

  await page.keyboard.press("Control+k");
  await page.keyboard.type("rellenar según el entorno");
  await page.keyboard.press("Enter");
  await expect.poll(() => red(page, 80, 100)).toBe(false);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(() => red(page, 80, 100)).toBe(true);

  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection({ x: 54, y: 74, width: 52, height: 52 }));
  await page.keyboard.press("Shift+J");
  await page.getByTestId("patch-mode-move").click();
  // Arrastra la selección 150 px a la derecha (en coordenadas del documento).
  const zoom = await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom);
  const box = (await page.locator(".viewport canvas").first().boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 150 * zoom, y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => red(page, 230, 100)).toBe(true);
  expect(await red(page, 80, 100)).toBe(false);
  expect((await page.evaluate(() => (window as any).__studio.useApp.getState().selection)).x).toBeGreaterThan(195);
  expect(errors).toEqual([]);
});
