import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: una capa de ajuste desatura lo de abajo sin tocar sus píxeles", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const dims = await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 100, y: 100, width: 200, height: 200 });
    s.setColors({ fg: "#ff0000" });
    return { w: s.doc.width, h: s.doc.height };
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + (r.w * 200) / dims.w, r.y + (r.h * 200) / dims.h);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  const paintId = (await app(page)).activeLayerId as string;
  const canvasPx = async () => {
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 60)))));
    return page.evaluate(() => {
      const c = document.querySelector("canvas") as HTMLCanvasElement;
      return Array.from(c.getContext("2d")!.getImageData(200, 200, 1, 1).data) as number[];
    });
  };
  expect((await canvasPx())[0]).toBe(255);

  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-new-adjust").click();
  await expect(page.getByTestId("adjust-panel")).toBeVisible();
  const adj = (await app(page)).doc.layers.find((l: any) => l.adjustsBelow);
  expect(adj).toMatchObject({ kind: "raster", assetId: null });

  await page.locator('[data-slider="saturation"] input').fill("-100");
  await expect
    .poll(async () => {
      const p = await canvasPx();
      return Math.abs(p[0] - p[1]) < 12 && p[0] < 200;
    })
    .toBe(true);

  // Los píxeles de la capa de pintura no cambian; ocultar el ajuste devuelve el rojo.
  const stillRed = await page.evaluate((id) => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((q: any) => q.id === id);
    return Array.from((window as any).__studio.getBitmap(l.assetId).getContext("2d").getImageData(200, 200, 1, 1).data)[0];
  }, paintId);
  expect(stillRed).toBe(255);
  await page.evaluate((id) => (window as any).__studio.useApp.getState().patchLayer(id, { visible: false }), adj.id);
  await expect.poll(async () => (await canvasPx())[0]).toBe(255);
  expect(errors).toEqual([]);
});
