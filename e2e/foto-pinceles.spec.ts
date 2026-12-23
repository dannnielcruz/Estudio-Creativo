import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

async function stroke(page: Page, y: number, x0 = 0.2, x1 = 0.8) {
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.move(r.x + r.w * x0, r.y + r.h * y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(r.x + r.w * (x0 + ((x1 - x0) * i) / 6), r.y + r.h * y);
  await page.mouse.up();
}
const alphaAt = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const st = (window as any).__studio.useApp.getState();
      const l = st.doc.layers.find((x: any) => x.id === st.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      return bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data[3];
    },
    [fx, fy],
  );

test("Foto: preajustes de pincel y estabilizador", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("brush");
  });
  const preset = async (group: string, id: string) => {
    await page.getByTestId("photo-library").click();
    await page.getByTestId(`draw-group-${group}`).click();
    await page.getByTestId(`draw-preset-${id}`).click();
    await page.keyboard.press("Escape");
  };
  await preset("Tinta", "tinta");
  const o = await page.evaluate(() => (window as any).__studio.useApp.getState().options);
  expect(o).toMatchObject({ brushSize: 8, brushHardness: 100, brushSmoothing: 70, brushSpacing: 6 });
  await preset("Básicos", "duro");
  expect((await page.evaluate(() => (window as any).__studio.useApp.getState().options)).brushSmoothing).toBe(0);

  // Con estabilizador alto el trazo llega igual hasta el final del recorrido (se completa al soltar).
  await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ brushSize: 30, brushSmoothing: 90 }));
  await stroke(page, 0.5);
  await expect.poll(() => alphaAt(page, 0.3, 0.5)).toBeGreaterThan(200);
  await expect.poll(() => alphaAt(page, 0.8, 0.5)).toBeGreaterThan(100);
  expect(errors).toEqual([]);
});
