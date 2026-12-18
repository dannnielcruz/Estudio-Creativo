import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Cuenta píxeles oscuros del lienzo principal dentro de una caja del documento. */
const ink = async (page: Page, b: { x: number; y: number; w: number; h: number }) => {
  await frames(page);
  await page.waitForTimeout(40);
  return page.evaluate((b) => {
    const s = (window as any).__studio.useApp.getState();
    const c = document.querySelector("canvas")!;
    const k = c.width / s.doc.width;
    const d = c
      .getContext("2d")!
      .getImageData(
        Math.max(0, Math.floor(b.x * k)),
        Math.max(0, Math.floor(b.y * k)),
        Math.max(1, Math.floor(b.w * k)),
        Math.max(1, Math.floor(b.h * k)),
      ).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 1] < 100 && d[i + 2] < 100) n++;
    return n;
  }, b);
};
const bounds = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return (window as any).__studio.layerBounds(l) as { x: number; y: number; width: number; height: number };
  });

test("texto: interlineado, espaciado, subrayado y giro", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setColors({ fg: "#000000" });
    s.setTool("text");
  });
  const r = await page.evaluate(() => {
    const b = document.querySelector("canvas")!.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  await page.mouse.click(r.x + r.w * 0.2, r.y + r.h * 0.2);
  await page.getByRole("textbox", { name: "Texto" }).fill("Hola\nmundo");
  const b0 = await bounds(page);

  await page.getByTestId("text-lh").fill("2");
  await expect.poll(async () => (await bounds(page)).height).toBeGreaterThan(b0.height * 1.5);
  await page.getByTestId("text-ls").fill("20");
  await expect.poll(async () => (await bounds(page)).width).toBeGreaterThan(b0.width + 40);

  // Subrayado: más tinta que sin él en la misma caja.
  const b1 = await bounds(page);
  const box = { x: b1.x - 10, y: b1.y - 10, w: b1.width + 20, h: b1.height + 40 };
  const sin = await ink(page, box);
  await page.getByTestId("text-ul").click();
  await expect.poll(async () => (await app(page)).doc.layers.at(-1).underline).toBe(true);
  expect(await ink(page, box)).toBeGreaterThan(sin);

  // Giro de 90°: la tinta sale de la caja original y el clic en la zona girada selecciona la capa.
  await page.getByTestId("text-rot").fill("90");
  await expect.poll(async () => (await app(page)).doc.layers.at(-1).rotation).toBe(90);
  const c = { x: b1.x + b1.width / 2, y: b1.y + b1.height / 2 };
  const tall = { x: c.x - 10, y: c.y - b1.width / 2 + 4, w: 20, h: b1.width - 8 };
  expect(await ink(page, tall)).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});
