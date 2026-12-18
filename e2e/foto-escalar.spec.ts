import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: Escalar imagen ×2 duplica el documento y los píxeles de las capas, y se deshace", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const before = await page.evaluate(() => {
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
  await page.mouse.click(r.x + (r.w * 200) / before.w, r.y + (r.h * 200) / before.h);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  const bmp = () =>
    page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const b = (window as any).__studio.getBitmap(l.assetId);
      const px = Array.from(
        b.getContext("2d").getImageData(Math.floor(b.width * 0.19), Math.floor(b.height * 0.19), 1, 1).data,
      ) as number[];
      return { w: b.width, h: b.height, lw: l.width, px };
    });
  const b0 = await bmp();

  await page.getByTestId("image-menu").click();
  await page.getByTestId("img-up2").click();
  await expect.poll(async () => (await app(page)).doc.width).toBe(before.w * 2);
  expect((await app(page)).doc.height).toBe(before.h * 2);
  await expect.poll(async () => (await bmp()).w).toBe(b0.w * 2);
  const b1 = await bmp();
  expect(b1.h).toBe(b0.h * 2);
  expect(b1.lw).toBe(b0.lw * 2);
  expect(b1.px[0]).toBeGreaterThan(200); // el cuadrado rojo sigue ahí, a mayor resolución

  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await app(page)).doc.width).toBe(before.w);
  expect((await bmp()).w).toBe(b0.w);
  expect(errors).toEqual([]);
});
