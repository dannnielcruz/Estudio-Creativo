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

test("Foto: Alt + arrastrar duplica la capa y mueve la copia", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const c = (await page.locator("canvas").first().boundingBox())!;
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("shape"));
  await drag(page, mid, { x: mid.x + 120, y: mid.y + 80 });
  const before = await layers(page);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("move"));
  const inside = { x: mid.x + 60, y: mid.y + 40 };
  await drag(page, inside, { x: inside.x + 90, y: inside.y }, "Alt");
  const after = await layers(page);
  expect(after.length).toBe(before.length + 1);
  const orig = after[before.length - 1],
    copy = after[before.length];
  expect(orig.x).toBe(before[before.length - 1].x);
  expect(copy.x).toBeGreaterThan(orig.x + 20);
  expect(copy.y).toBe(orig.y);
  // Sin Alt, arrastrar solo mueve (no duplica).
  await drag(page, { x: inside.x + 90, y: inside.y }, { x: inside.x + 120, y: inside.y });
  expect((await layers(page)).length).toBe(after.length);
  expect(errors).toEqual([]);
});
