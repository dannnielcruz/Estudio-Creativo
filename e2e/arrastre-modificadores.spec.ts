import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const layers = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp.getState().doc.layers.map((l: any) => ({ x: l.x, y: l.y, w: l.width, h: l.height, shape: l.shape })),
  );

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, key?: string) {
  if (key) await page.keyboard.down(key);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
  await page.mouse.up();
  if (key) await page.keyboard.up(key);
}

test("Foto: formas desde el centro con Alt o Ctrl/⌘", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  const zoom = await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.view.zoom);

  const shape = async (key?: string) => {
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
    const before = (await layers(page)).length;
    await drag(page, mid, { x: mid.x + 100, y: mid.y + 60 }, key);
    return (await layers(page))[before];
  };
  const plain = await shape();
  expect(plain.w).toBeCloseTo(100 / zoom, -1);
  for (const key of ["Alt", "Control"]) {
    const l = await shape(key);
    // El punto donde empezó el arrastre queda en el centro de la forma: sale el doble de grande y desplazada media anchura.
    expect(Math.abs(l.w - 2 * plain.w)).toBeLessThan(4);
    expect(Math.abs(l.x - (plain.x - plain.w))).toBeLessThan(4);
    expect(Math.abs(l.y - (plain.y - plain.h))).toBeLessThan(4);
  }
  expect(errors).toEqual([]);
});
