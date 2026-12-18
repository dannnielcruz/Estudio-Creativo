import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());

test("Foto: girar una capa sin destruirla y aplicar el giro al rasterizar", async ({ page }) => {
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
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setTool("move");
  });
  const id = (await app(page)).activeLayerId as string;
  const px = async (x: number, y: number) => {
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 60)))));
    return page.evaluate(
      ([x, y]) =>
        Array.from((document.querySelector("canvas") as HTMLCanvasElement).getContext("2d")!.getImageData(x, y, 1, 1).data) as number[],
      [x, y] as const,
    );
  };
  const mx = dims.w - 200,
    my = dims.h - 200;
  expect((await px(200, 200))[0]).toBe(255);

  // Giro de 180° desde el panel: el rojo aparece en el punto opuesto y el bitmap original no cambia.
  await page.getByTestId("raster-rot").fill("180");
  await expect.poll(async () => (await px(mx, my))[0]).toBe(255);
  expect((await px(200, 200))[1]).toBe(255);
  const layer = (await app(page)).doc.layers.find((l: any) => l.id === id);
  expect(layer.rotation).toBe(180);
  expect(layer.width).toBe(dims.w);

  // Rasterizar aplica el giro: la capa pierde `rotation` y el resultado se ve igual.
  await page.getByTestId("layer-menu").click();
  await page.getByTestId("layer-rasterize").click();
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === id).rotation).toBeUndefined();
  expect((await px(mx, my))[0]).toBe(255);
  expect((await px(200, 200))[1]).toBe(255);

  // Deshacer vuelve al giro no destructivo.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  await expect.poll(async () => (await app(page)).doc.layers.find((l: any) => l.id === id).rotation).toBe(180);
  expect(errors).toEqual([]);
});
